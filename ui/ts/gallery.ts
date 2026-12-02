import { distinct, num } from '@redpanda-lineage/data/export'
import Env from '@redpanda-lineage/ui/environment'
import * as Language from '@redpanda-lineage/ui/language'
import { Defaults, Emoji, Gui, Polyglots, Tags } from '@redpanda-lineage/ui/lookup'
import * as Message from '@redpanda-lineage/ui/message'
import * as Page from '@redpanda-lineage/ui/page'
import P, * as Pandas from '@redpanda-lineage/ui/pandas'
import * as Show from '@redpanda-lineage/ui/show'
import * as Touch from '@redpanda-lineage/ui/touch'

/** 
 * Operations and state related to photo galleries.
 *
 * This module, given a list of photos, will create many types of photo
 * galleries, including single frame _Carousel_ views with dogear navigation
 * gets and swipe controls, as well as larger pageable galleries.
 *
 * The Gallery instance has two types of methods: photo methods (for dealing
 * with single-photo panda info), and media methods (for dealing with photos
 * with multiple pandas).
 */

/**
 * Lay a short explanation over the placeholder image when an animal has no
 * photo, when its photo is an Instagram post (no longer embeddable), or when
 * its photo fails to load. Pass `null` to clear the note when a real photo is
 * shown again (e.g. paging through the carousel).
 */
type PhotoMissingReason = "photo_none" | "photo_instagram" | "photo_unavailable"
function photoMissingNote(image: HTMLImageElement, reason: PhotoMissingReason | null, photoUrl?: string) {
  const attach = (): boolean => {
    const frame = image.parentElement
    if (!frame)
      return false
    let note = frame.querySelector<HTMLDivElement>(':scope > .photoMissingNote')
    if (reason == null) {
      note?.remove()
      return true
    }
    if (!note) {
      note = document.createElement('div')
      note.className = "photoMissingNote"
      frame.appendChild(note)
    }
    note.replaceChildren(document.createTextNode(Gui[reason][Env.language]))
    if (reason == "photo_instagram" && photoUrl) {
      const link = document.createElement('a')
      link.href = url.href(photoUrl)
      link.target = "_blank"
      link.rel = "noopener"
      link.innerText = `${Gui.photo_instagram_link[Env.language]} ↗`
      note.appendChild(link)
    }
    return true
  }
  // The carousel image isn't in its frame yet on the first render
  if (!attach())
    requestAnimationFrame(attach)
}

type CarouselType = "panda" | "wild" | "zoo"
/** 
 * On the panda results card, a single photo is shown. On mobile, this photo
 * can be swiped left and right, and on computers, a dog ear appears when the
 * mouse pointer hovers on the photo. In this way, many hundreds of photos
 * are viewable, from within a single `<img>` frame on a single results card.
 */
export interface Carousel {
  /** `panda` `zoo` or `wild`, used for `element_class` and node return types */
  type: CarouselType,
  /** `pandaPhoto` or `zooPhoto` */
  element_class: string,
  /** Default image to load for a photo in this gallery */
  fallback_url: string,
  /** `<img>` element the carousel loads photos into */
  image: HTMLImageElement,
  /** photo index of the photo being shown */
  index: number,
  /** 
   * information about the animal or zoo this gallery is for, along with the
   * currently displayed photo `info.photo`.
   */
  info: EnrichedEntity,
  /** random string to guarantee events select the correct carousel by id */
  unique: string
}
export class Carousel {
  type: CarouselType = "panda"
  element_class = "pandaPhoto"
  fallback_url = Defaults.photo.url
  image = document.createElement('img')
  index = 1
  info: EnrichedEntity
  unique: string

  constructor(info: EnrichedEntity, type: CarouselType, fallback_url?: string) {
    this.info = info   // Old photo value == info.photo
    this.type = type
    this.element_class = `${this.type}Photo`
    // Define index value for which of an animal's photos we'll display by
    // default. Doesn't apply to zoo info, so we have a default standby value
    this.index = ("photo_index" in info)
      ? info.photo_index
      : 1
    // Galleries need unique IDs, in case somehow the same animal appears twice
    // in output results for a page.
    this.unique = Math.random().toString(36).slice(2)
    if (fallback_url)
      this.fallback_url = fallback_url
    // Gallery instance has a single photo frame that we attach event handlers
    // to for loading images from random sources
    this.image.setAttribute("loading", "lazy")
    // Firefox has a bug when touch handlers register on browsers that don't
    // have them, so try to limit touch events to only browsers that have it.
    if ('ontouchstart' in document.documentElement) {
      Touch.addSwipeHandler(this, this.image, Touch.processPhoto)
    }
  }

  /**
   * If the media exists for an entity, display it. If it's missing, display a
   * placeholder empty frame that takes up the same amount of space on the page.
   * Support using class variables by default, but allow the `photoSwap` function
   * to use unique parameters as it needs.
   */
  displayPhoto(
    image=this.image,
    photoUrl=this.info.photo,
    id=this.info._id,
    index=this.index
  ) {
    // Fill in details of the image we are displaying
    if (photoUrl == undefined) {
      image.src = this.fallback_url
      if (this.type != "zoo") photoMissingNote(image, "photo_none")
    } else {
      // HACK: passing just the animal id from touch handlers
      image.id = `${this.unique}_${this.type}/${num(id)}/photo/${index}`   // For carousel
      image.className = `${this.unique}_${this.type}/${num(id)}/photo`
      photoMissingNote(image, null)
      const shown = url.process(image, photoUrl)
      if (!shown && this.type != "zoo")
        photoMissingNote(image, photoUrl.indexOf("ig") == 0 ? "photo_instagram" : "photo_unavailable", photoUrl)
    }
    image.addEventListener("error", () => {
      image.src = this.fallback_url
      if (this.type != "zoo") photoMissingNote(image, "photo_unavailable")
    })
  }

  /** The hover over or swipe menu for photo navigation */
  displayPhotoNavigation() {
    const span_link = document.createElement('a')
    span_link.className = "navigatorLink"
    span_link.id = `${this.unique}_${this.type}/${num(this.info._id)}/navigator`
    span_link.href = "javascript:;"
    const span = document.createElement('span')
    span.className = "navigator"
    // Clickable dogears when you have a carousel of more than one photo
    if (this.photoCount() < 2) {
        span.innerText = Emoji.no_more
        // Disable default right-click behaviors (context menu)
        span_link.addEventListener('contextmenu', (e) => e.preventDefault())
        // Disable default middle-click behaviors (open new tab)
        span_link.addEventListener('auxclick', (e) => {
          if (e.button == 1)
            e.preventDefault()
        })
    } else {
      span.innerText = `${this.index}`
      span_link.addEventListener('click', () => {  // Left click event
        this.photoNext(this.info._id)
        condenseDogEar(span)
        window.dispatchEvent(Page.profile.qr_update)
      })
      span_link.addEventListener('contextmenu', (e) => {   // Right click event
        e.preventDefault()   // Prevent normal context menu from firing
        this.photoPrevious(this.info._id)
        condenseDogEar(span)
        window.dispatchEvent(Page.profile.qr_update)
      })
      span_link.addEventListener('auxclick', (e) => {   // Middle click event
        if (e.button == 1) {
          e.preventDefault()   // Prevent middle click opening a new tab
          this.photoRandom(this.info._id)
          condenseDogEar(span)
          window.dispatchEvent(Page.profile.qr_update)
        }
      })
    }
    span_link.appendChild(span)
    condenseDogEar(span)   // More than three digits?
    return span_link
  }

  /** Utility function to get the current number of photos */
  photoCount() {
    const entity = this.photoEntity()
    return entity.photos.length
  }

  /** Utility function to get the proper entity for photo counts */
  photoEntity(entity_id=this.info._id) {
    switch (this.type) {
      case "panda":
        return Pandas.graphId<NodePanda>(entity_id)
      case "wild":
        return Pandas.graphId<NodeWild>(entity_id)
      case "zoo":
        return Pandas.graphId<NodeZoo>(entity_id)
    }
  }

  /** Navigation input event -- load the next photo in the carousel */
  photoNext(entity_id=this.info._id) {
    // HACK: from touch handlers, add the unique identifiers
    const carousel_id = (!entity_id.includes("_"))
      ? `${this.unique}_${this.type}/${num(entity_id)}`
      : entity_id
    const querySafeClassName = CSS.escape(`${carousel_id}/photo`)
    const current_photo_element =
      document.querySelector<HTMLImageElement>(`.${querySafeClassName}`)
    if (!current_photo_element) return
    const current_photo_index = parseInt(current_photo_element.id.split("/")[3])
    this.photoSwap(current_photo_element, current_photo_index + 1)
  }

  /** Navigation input event -- load the previous photo in the carousel */
  photoPrevious(entity_id=this.info._id) {
    // HACK: from touch handlers, it lacks the unique carousel id
    const carousel_id = (!entity_id.includes("_"))
      ? `${this.unique}_${this.type}/${num(entity_id)}`
      : entity_id
    const querySafeClassName = CSS.escape(`${carousel_id}/photo`)
    const current_photo_element =
      document.querySelector<HTMLImageElement>(`.${querySafeClassName}`)
    if (!current_photo_element) return
    const current_photo_index = parseInt(current_photo_element.id.split("/")[3])
    this.photoSwap(current_photo_element, current_photo_index - 1)
  }

  /** Navigation input event -- load a random-index photo of this animal */
  photoRandom(entity_id=this.info._id) {
    // HACK: from touch handlers, it lacks the unique carousel id
    const carousel_id = (!entity_id.includes("_"))
      ? `${this.unique}_${this.type}/${num(entity_id)}`
      : entity_id
    if (entity_id.includes("_"))
      entity_id = carousel_id.split("_").pop() as string
    const querySafeClassName = CSS.escape(`${carousel_id}/photo`)
    const current_photo_element =
      document.querySelector<HTMLImageElement>(`.${querySafeClassName}`)
    if (!current_photo_element) return
    const current_photo_index = parseInt(current_photo_element.id.split("/")[3])
    // Randomly choose the next id
    const entity = Pandas.graphId<PhotoGraphNode>(entity_id)
    let next_index = current_photo_index
    if (entity.photos.length > 1)
      while (next_index == current_photo_index) {
        const nextPhoto = Pandas.randomChoice(entity.photos, 1)[0]
        // Natural number index
        next_index = entity.photos.indexOf(nextPhoto) + 1
      }
    this.photoSwap(current_photo_element, next_index)
  }

  /** Switch the currently displayed photo to the next one in the list */
  photoSwap(photo: HTMLImageElement, desired_index: number) {
    // Find the dog ear by class, not by position: the frame can also hold
    // a photoMissingNote after it
    const span_link = photo.parentNode.querySelector('.navigatorLink')
    const [_rnt, entity_num, _, last_index] = photo.id.split("/")
    const max_index = this.photoCount()
    let new_index = 1   // Fallback value
    if (desired_index < 1)
      new_index = max_index
    else if (desired_index > max_index)
      new_index = (desired_index % max_index)
    else
      new_index = desired_index
    // Update the photo index we are tracking so other method calls DTRT
    this.index = new_index
    // Replace the span navigation id if we have an actual carousel
    if (max_index > 1)
      span_link.childNodes[0].innerText = `${this.index}`
    else
      return  // No carousel, no need to actually swap photos
    // Grab the photo
    const entity_id = `${this.type}.${entity_num}`
    const entity = this.photoEntity(entity_id)
    // Array index starts from zero
    const newChoice = entity.photos[new_index - 1]
    // Update displayed photo
    this.displayPhoto(photo, newChoice.url, entity_id, this.index)
    // Update animal credit info and the photographer credit's apple points
    const info = Pandas.profilePhoto(entity, new_index)
    this.singlePhotoCredit(info, parseInt(last_index), this.index)
    this.userApplePoints(info, parseInt(last_index), this.index)
  }

  /** Replace the photographer's credit info for a panda's photo */
  singlePhotoCredit(info: EnrichedPhoto, last_index: number, current_index: number) {
    const entity_id = info._id
    const querySafeId =
      CSS.escape(`#${this.type}/${num(entity_id)}/author/${last_index}`)
    const credit_link = document.querySelector<HTMLAnchorElement>(querySafeId)
    if (!credit_link) return
    credit_link.id = `${this.type}/${num(entity_id)}/author/${current_index}`
    if (!Object.keys(Defaults.authors).includes(info.author))
      credit_link.href = info.reference
    else
      credit_link.removeAttribute("href")   // No more link
    credit_link.target = "_blank"   // Open in new tab
    credit_link.innerText = `${Emoji.camera} ${info.author}`
  }

  /** Replace the photographer's apple points (number of photos on the site) */
  userApplePoints(info: EnrichedPhoto, last_index: number, current_index: number) {
    const entity_id = info._id
    const querySafeId =
      CSS.escape(`#${this.type}/${num(entity_id)}/counts/${last_index}`)
    const apple_link = document.querySelector<HTMLAnchorElement>(querySafeId)
    if (!apple_link) return
    apple_link.id = `${this.type}/${num(entity_id)}/counts/${current_index}`
    if (!Object.keys(Defaults.authors).includes(info.author)) {
      const apple_count = P.db._photo.credit[info.author]
      apple_link.href = `#credit/${info.author}`
      apple_link.innerText = `${Emoji.gift} ${apple_count}`
      if (apple_count >= 1000) {
        apple_link.innerText = `${Emoji.megagift} ${apple_count}`
      }
    } else {
      apple_link.innerText = ""
    }
  }
}

/** Standalone gallery/photo construction methods */

/** 
 * Take a gallery photo. If it's a special URL format, process it into a final
 * photo URI.
 */
export const url = {
  /** Get the thumbnail uri from self-hosting */
  codaworry: (image: HTMLImageElement, input_uri: string) => {
    const uri_split = input_uri.split("/")
    const cwdc_locator = uri_split.pop()
    const cwdc_url = `https://www.codaworry.com/images/submitted/${cwdc_locator}`
    image.src = cwdc_url
  },
  /** Unroll various custom link formats into things that work as href */
  href: (uri: string) => {
    if (uri.indexOf("http") == 0)
      return uri
    else if (uri.indexOf("ig") == 0) {
      const ig_locator = uri.split("/")[2]
      return `https://www.instagram.com/p/${ig_locator}`
    } else if (uri.indexOf("cwdc") == 0) {
      const cwdc_locator = uri.split("/")[2]
      return `https://www.codaworry.com/images/submitted/${cwdc_locator}`
    } else { 
      return Defaults.photo.url
    }
  },
  /** 
   * Support a colorful cast of formats for getting underlying image hrefs.
   * The `<img>` element is processed and eventually its `src` is updated
   */
  process: (image: HTMLImageElement, uri: string): boolean => {
    if (uri.indexOf("http") == 0) {
      image.src = uri
    } else if (uri.indexOf("cwdc") == 0) {
      url.codaworry(image, uri)
    } else {
      image.src = Defaults.photo.url   // Default image
      return false   // Format we can't display (e.g. `ig://` posts)
    }
    return true
  }
}

/** 
 * For a panda's birthday, grab a handful of photos (3 by default). Display a
 * birthday header above the photos and credit messages below each one.
 */
export function birthdayPhotoCredits(photo_count=3, max_animals=5) {
  const birthday_div = document.createElement('div')
  // Pandas must be alive, and have at least photo_count photos
  let birthday_animals = Pandas.searchBirthdayToday(true, photo_count)
  const birthday_count = birthday_animals.length
  if (birthday_count > max_animals) {
    birthday_animals = Pandas.searchBirthdayLitterBias(true, photo_count, max_animals)
    const overflow = Message.birthday_overflow(birthday_count)
    birthday_div.appendChild(overflow)
  }
  for (const animal of birthday_animals) {
    const info = Show.acquirePandaInfo(animal)
    const years_old = Pandas.ageYears(animal)
    // Post the birthday message (with age in years)
    const message = Message.birthday(info.name, num(info._id), years_old)
    birthday_div.appendChild(message)
    const photos = Pandas.searchPhotoTags([animal], ["portrait"], "photos", "first")
    for (const photo of Pandas.randomChoice(photos, photo_count)) {
      const img_link = document.createElement('a')
      // Link to the original instagram media
      img_link.href = `#panda/${num(animal._id)}/photo/${photo.index}`
      const img = document.createElement('img')
      img.setAttribute("loading", "lazy")
      // Set the photo, even if it takes an extra XHR
      url.process(img, photo.url)
      img_link.appendChild(img)
      // Link to the original instagram media
      const caption_link = document.createElement('a')
      caption_link.href = url.href(photo.reference)
      caption_link.target = "_blank";   // Open in new tab
      const caption = document.createElement('h5')
      caption.className = "caption birthdayMessage"
      const caption_span = document.createElement('span')
      caption_span.innerText = `${Emoji.camera} ${photo.author}`
      // TODO: condenser
      caption.appendChild(caption_span)
      caption_link.appendChild(caption)
      const container = document.createElement('div')
      container.className = "photoSample quarterPage"
      container.appendChild(img_link)
      container.appendChild(caption_link)
      birthday_div.appendChild(container)
    }
  }
  return birthday_div
}

/** Change a dogear text style based on how many digits in the index number */
export function condenseDogEar(nav: HTMLSpanElement) {
  switch (nav.innerText.length) {
    case 3:
      nav.classList.remove("fourDigits")
      nav.classList.add("threeDigits")
      break
    case 4:
      nav.classList.remove("threeDigits")
      nav.classList.add("fourDigits")
      break
    default:
      nav.classList.remove("threeDigits")
      nav.classList.remove("fourDigits")
  }
}

/** `pandaPhotoCredits` and `zooPhotoCredits`, interleaved as results */
export function creditPhotos(results: QueryResult, max_hits: number) {
  const photo_results = creditPhotosPage(0, results, max_hits)
  const content_divs = photo_results["output"]
  const photo_count = photo_results["hit_count"]
  // Write some HTML with summary information for the user and the photo count
  const header = (results.filter != undefined)
    ? Message.creditSingleFilter(
        results.subject, results.filter, photo_count)
    : Message.credit(results.subject, photo_count)
  content_divs.unshift(header)
  return content_divs
}

/**
 * Use a page counter to determine where in the results count to start showing
 * photos. If photos on this page < `max_hits`, hide the next page button
 * 
 * TODO: `zooPhotoCredits` and `pandaPhotoCredits` shouldn't return divs yet,
 * to prevent loading the entire image set each time you only want `set/N`
 */
function creditPhotosPage(page: number, results: QueryResult, max_hits: number) {
  let content_divs: HTMLDivElement[] = []
  const initial_max_hits = max_hits
  // We must unspool the results because each entity we query here can have
  // multiple results returned, and the paging must only return the first
  // max_hits content.
  const grab_photos = results.hits
    .map(entity => entity as PhotoGraphNode)
    .flatMap(entity => nodePhotoCredits(entity, results.subject))
  const starting_point = page * Env.paging.results_count
  // Working copy of photo set, starting at the nth page of photos
  let content_photos = grab_photos.slice(starting_point)
  const hit_count = content_photos.length
  // Refresh, but show more than just the normal photo_count
  // TODO: this may not work across history changes
  if (page == 0 && Env.paging.shown_pages > 1)
    max_hits = Env.paging.shown_pages * max_hits
  if (hit_count <= max_hits) {
    // Last page of content. Hide Next button
    Env.paging.display_button = false
  } else {
    // Limit to just photo_count of the output
    content_photos = content_photos.slice(0, max_hits)
    // Set callbacks for next button, and redraw footer
    Env.paging.callback.function = creditPhotosPage
    const pages_shown = initial_max_hits / Env.paging.results_count
    Env.paging.callback.arguments = [
      page + pages_shown,
      results,
      Env.paging.results_count
    ]
    Env.paging.callback.frame_id = "contentFrame"
  }
  // Take the desired content_photos and convert them to divs
  content_photos.forEach(function(photo) {
    if (photo.type == "panda" || photo.type == "media")
      content_divs = content_divs.concat(pandaPhotoCreditSingle(photo))
    if (photo.type == "zoo")
      content_divs = content_divs.concat(zooPhotoCreditSingle(photo))
  })
  // Redraw footer to update the paging button
  Page.footer.redraw("results")
  return {
    "output": content_divs,
    "hit_count": grab_photos.length
  }
}

/**
 * Create a profile page frame for a single animal, give it a nametag, and
 * additionally, give it a relationship value.
 */
export function familyProfilePhoto(
  animal: NodePanda,
  chosen_photo: EnrichedPhoto,
  relationship: string,
  frame_class?: string,
  multiple=false
) {
  const info = Show.acquirePandaInfo(animal)
  // The overall container
  const container = document.createElement('div')
  container.className = "photoSample"
  if (frame_class != undefined)
    container.classList.add(frame_class)
  // Photo container
  const clickable_photo = document.createElement('a')
  clickable_photo.target = "_blank"
  if (chosen_photo && chosen_photo.url != Defaults.photo.url)
    clickable_photo.href = url.href(chosen_photo.url)
  const image = document.createElement('img')
  image.setAttribute("loading", "lazy")
  // Set the photo, even if it takes an extra XHR
  const photoUrl = (chosen_photo)
    ? chosen_photo.url
    : Defaults.photo.url
  url.process(image, photoUrl)
  clickable_photo.appendChild(image)
  container.appendChild(clickable_photo)
  // Family name caption
  const animal_name = document.createElement('a')
  animal_name.href = `#profile/${num(animal._id)}`
  const animal_text = document.createElement('h5')
  animal_text.className = "caption familyName"
  animal_text.innerText = info.name
  animal_name.appendChild(animal_text)
  animal_name.addEventListener("click", Show.topButton.action)
  container.appendChild(animal_name)
  // Family title caption.
  if (relationship != undefined) {
    const animal_relation = document.createElement('a')
    animal_relation.href = `#profile/${num(animal._id)}`
    const relation_text = document.createElement('h5')
    relation_text.className = "caption familyTitle"
    const gender = Show.genderAnimal(animal, "caption gender")
    relation_text.appendChild(gender)
    // Span text can be cinched/tightened if too wide
    const span = document.createElement('span')
    const text = document.createTextNode(relationship)
    // TODO: cinch for any strings longer than X characters
    // TODO: cinch/make text smaller if also emojis exist
    if (relationship == Gui.quadruplet["en"])
      span.classList.add("condensed")
    span.appendChild(text)
    relation_text.appendChild(span)
    // Emoji separation not cinched
    let emojis = ""
    if (relationship == Gui.me[Env.language])
      emojis = "\u200A" + Emoji.profile
    if (multiple == true)
      emojis = Emoji.question
    if (animal.death != undefined)
      emojis = emojis + "\u200A" + Emoji.died
    const emoji_text = document.createTextNode(emojis)
    relation_text.appendChild(emoji_text)
    animal_name.appendChild(relation_text)
  }
  return container
}

type GroupPhoto = {
  entity: NodeMedia | NodePanda,
  photo: Photo
}

/**
 * Get media photos (of two or more animals), which include a particular
 * animal. Return a set of divs that includes both images and the titles
 * for each image.
 */
function groupPhotos(id_list: string[]) {
  const photo_list = []
  for (const id of id_list) {
    const entities = Pandas.searchPandaMedia(id, true)
    for (const entity of entities) {
      const photos = entity.photos
      for (const photo of photos) {
        photo_list.push(<GroupPhoto>{
          "entity": entity,
          "photo": photo
        })
      }
    }
  }
  return Pandas.shuffleWithSeed(photo_list, Env.paging.seed)
}

/**
 * Get the Nth page of group photos. Since we don't have a ton of group photos
 * in general, I figure this is OK to write in terms of the older groupPhotos
 * which parses all photos and writes name tags and such.
 */
export function groupPhotosPage(page: number, id_list: string[], photo_count: number) {
  const initial_photo_count = photo_count
  if (page == 0 && Env.paging.shown_pages > 1) { 
    // Refresh, but show more than just the normal photo_count
    photo_count = Env.paging.shown_pages * photo_count
  }
  const entityPhotos = groupPhotos(id_list)   // All photos
  let chosen = entityPhotos.slice(page * photo_count)   // Choose just this page
  // Last page of content. Hide Next button
  if (chosen.length <= photo_count)
    Env.paging.display_button = false
  else {
    // Limit to just photo_count of the output
    chosen = chosen.slice(0, photo_count)
    Env.paging.callback.function = groupPhotosPage
    Env.paging.callback.arguments = [
      page + 1,
      id_list,
      initial_photo_count
    ]
    Env.paging.callback.frame_id = "contentFrame"
  }
  // Now that photos are whittled down, make divs
  const output = []
  for (const entityPhoto of chosen) {
    const container = groupPhotoSingle(entityPhoto)
    output.push(container)      
  }
  // Redraw the footer menu to update the paging button
  Page.footer.redraw("profile")
  return {
    "output": output
  }
}

/** 
 * Similar to `groupPhotos`, but each photo must have all animals represented
 * in the input id list.
 */
function groupPhotosIntersect(id_list: string[]) {
  const output = []
  const entities = Pandas.searchPandaMediaIntersect(id_list)
  for (const entity of entities) {
    const photos = entity.photos
    for (const photo of photos) {
      output.push({
        "entity": entity,
        "photo": photo
      })
    }
  }
  return output
}

/**
 * Clone of `groupPhotosPage`, with the constraint that all photos must be of
 * the entire list of animals in the id_list. This is a callback that has to
 * conform to the other group*Page function arity.
 */
export function groupPhotosIntersectPage(page: number, id_list: string[], photo_count: number) {
  const initial_photo_count = photo_count
  // Refresh, but show more than just the normal photo_count
  if (page == 0 && Env.paging.shown_pages > 1)
    photo_count = Env.paging.shown_pages * photo_count
  const entityPhotos = groupPhotosIntersect(id_list)
  let chosen = entityPhotos.slice(page * photo_count)   // Choose just this page
  // Last page of content. Hide Next button
  if (chosen.length <= photo_count)
    Env.paging.display_button = false
  else {
    // Limit to just photo_count of the output
    chosen = chosen.slice(0, photo_count)
    Env.paging.callback.function = groupPhotosIntersectPage
    Env.paging.callback.arguments = [
      page + 1,
      id_list,
      initial_photo_count
    ]
    Env.paging.callback.frame_id = "contentFrame"
  }
  // Now that photos are whittled down, make divs
  const output = []
  for (const entityPhoto of chosen) {
    const container = groupPhotoSingle(entityPhoto)
    output.push(container)
  }
  // Redraw the footer menu to update the paging button
  Page.footer.redraw("profile")
  return {
    "output": output
  }
}

function groupPhotoSingle(entityPhoto: GroupPhoto) {
  // TOWRITE: image styles based on url being medium or large
  const imgUrl = entityPhoto.photo.url
  const img_link = document.createElement('a')
  img_link.href = url.href(imgUrl)
  const img = document.createElement('img')
  img.setAttribute("loading", "lazy")
  // Set the photo, even if it takes an extra XHR
  url.process(img, imgUrl)
  img_link.appendChild(img)
  // Names of the group photos
  const caption_names = document.createElement('h5')
  caption_names.className = "caption groupMediaName"
  const caption_names_span = document.createElement('span')
  caption_names_span.innerText =
    Pandas.groupMediaCaption(entityPhoto.entity as NodeMedia, entityPhoto.photo)
  caption_names.appendChild(caption_names_span)
  const caption_names_link = document.createElement('a')
  const panda_route = entityPhoto.entity["panda.tags"].join("/")
  caption_names_link.href = `#group/${panda_route}`
  caption_names_link.appendChild(caption_names)
  // Credit for the group photos
  const author = entityPhoto.photo.author
  const caption_credit_link = document.createElement('a')
  caption_credit_link.href = `#credit/${author}`   // build from author info
  const caption_credit = document.createElement('h5')
  caption_credit.className = "caption groupMediaAuthor"
  const caption_credit_span = document.createElement('span')
  caption_credit_span.innerText = `${Emoji.apple} ${author}`
  caption_credit.appendChild(caption_credit_span)
  caption_credit_link.appendChild(caption_credit)
  // Put it all in a frame
  const container = document.createElement('div')
  container.className = "photoSample"
  if ((imgUrl.indexOf("/l") == imgUrl.length - 2) && 
      (imgUrl.indexOf("ig://") == 0)) {
    container.classList.add("halfPage")
  } else if ((imgUrl.indexOf("/m") == imgUrl.length - 2) &&
             (imgUrl.indexOf("ig://") == 0)) {
    container.classList.add("quarterPage")
  } else if (imgUrl.indexOf("ig://") == -1) {
    container.classList.add("fullPage")   // self-hosted images
  } else {
    container.classList.add("quarterPage")
  }
  container.appendChild(img_link)
  container.appendChild(caption_names_link)
  container.appendChild(caption_credit_link)
  return container
}

/** Generic version of the birthday / memorial logic */
export function genericPhotoCredits(
  id_list: string[],
  photo_count: number,
  tag_list: string[],
  message_function: (...args: unknown[]) => string,
  message_params: string[]
) {
  const generic_div = document.createElement('div')
  for (const id of id_list) {
    const animal = Pandas.graphId<NodePanda>(id)
    const message = message_function.apply(null, message_params)
    generic_div.appendChild(document.createTextNode(message))
    const photos = Pandas.searchPhotoTags([animal], tag_list, "photos", "first")
    for (const photo of Pandas.randomChoice(photos, photo_count)) {
      const img_link = document.createElement('a')
      // Link to the original instagram media
      img_link.href = `#panda/${num(animal._id)}/photo/${photo.index}`
      const img = document.createElement('img')
      img.setAttribute("loading", "lazy")
      // Set the photo, even if it takes an extra XHR
      url.process(img, photo.url)
      img_link.appendChild(img)
      // Link to the original instagram media
      const caption_link = document.createElement('a')
      caption_link.href = url.href(photo.reference)
      caption_link.target = "_blank"   // Open in new tab
      const caption = document.createElement('h5')
      caption.className = "caption memorialMessage"
      const caption_span = document.createElement('span')
      caption_span.innerText = `${Emoji.camera} ${photo.author}`
      // TODO: condenser
      caption.appendChild(caption_span)
      caption_link.appendChild(caption)
      const container = document.createElement('div')
      container.className = "photoSample quarterPage"
      container.appendChild(img_link)
      container.appendChild(caption_link)
      generic_div.appendChild(container)
    }
  }
  return generic_div
}

/** 
 * Give it manual-compiled lists of animals who died recently. Return a div
 * with the exact desired output.
 */
export function memorialPhotoCredits(
  id_list: string[], 
  photo_count=5, 
  message_function: (...args: any[]) => HTMLDivElement
) {
  const memorial_div = document.createElement('div')
  for (const id of id_list) {
    const animal = Pandas.graphId<NodePanda>(id)
    const info = Show.acquirePandaInfo(animal)
    const message =
      message_function(info.name, num(info._id), info.birthday, info.death)
    memorial_div.appendChild(message)
    const photos = Pandas.searchPhotoTags([animal], ["portrait"], "photos", "first")
    for (const photo of Pandas.randomChoice(photos, photo_count)) {
      const img_link = document.createElement('a')
      // Link to the original instagram media
      img_link.href = `#panda/${num(animal._id)}/photo/${photo.index}`
      const img = document.createElement('img')
      img.setAttribute("loading", "lazy")
      // Set the photo, even if it takes an extra XHR
      url.process(img, photo.url)
      img_link.appendChild(img)
      // Link to the original instagram media
      const caption_link = document.createElement('a')
      caption_link.href = url.href(photo.reference)
      caption_link.target = "_blank"   // Open in new tab
      const caption = document.createElement('h5')
      caption.className = "caption memorialMessage"
      const caption_span = document.createElement('span')
      caption_span.innerText = `${Emoji.camera} ${photo.author}`
      // TODO: condenser
      caption.appendChild(caption_span)
      caption_link.appendChild(caption)
      const container = document.createElement('div')
      container.className = "photoSample quarterPage"
      container.appendChild(img_link)
      container.appendChild(caption_link)
      memorial_div.appendChild(container)
    }
  }
  return memorial_div
}

/**
 * Give it manual-compiled lists of group animals who died recently. Return a
 * div with the exact desired output. Use manually defined `id_list` to decide
 * the proper aesthetic ordering of names.
 */
export function memorialPhotoCreditsGroup(group_id: string, id_list: string[], photo_count=5) {
  const memorial_div = document.createElement('div')
  const group = Pandas.graphId<NodeMedia>(group_id)
  // id_list is already prefix-IDs
  const name_list = id_list.map(prefixId => Pandas.graphId<NodePanda>(prefixId))
                           .map(animal => Language.fallback_name(animal))
  const name_string = Language.commaPhraseBare(name_list)
  // Urls need a numeric id list, not prefix-ids
  const numIdListString = id_list.map(id => num(id)).join("/")
  const message = Message.memorialGroup(name_string, numIdListString)
  memorial_div.appendChild(message)
  // Group photos
  let photos = Pandas.searchPhotoTags([group], ["portrait"], "photos", "first")
  // Individual photos
  for (const id of id_list) {
    const animal = Pandas.graphId<NodePanda>(id)
    const individual_all =
      Pandas.searchPhotoTags([animal], ["portrait"], "photos", "first")
    const individual_sample = Pandas.randomChoice(individual_all, 2)
    photos = photos.concat(individual_sample)
  }
  photos = Pandas.shuffle(photos)
  for (const photo of Pandas.randomChoice(photos, photo_count)) {
    const img_link = document.createElement('a')
    img_link.href = `#group/${numIdListString}`
    const img = document.createElement('img')
    img.setAttribute("loading", "lazy")
    // Set the photo, even if it takes an extra XHR
    url.process(img, photo.url)
    img_link.appendChild(img)
    // Link to the original instagram media
    const caption_link = document.createElement('a')
    caption_link.href = url.href(photo.reference)
    caption_link.target = "_blank"   // Open in new tab
    const caption = document.createElement('h5')
    caption.className = "caption memorialMessage"
    const caption_span = document.createElement('span')
    caption_span.innerText = `${Emoji.camera} ${photo.author}`
    // TODO: condenser
    caption.appendChild(caption_span)
    caption_link.appendChild(caption)
    const container = document.createElement('div')
    container.className = "photoSample quarterPage"
    container.appendChild(img_link)
    container.appendChild(caption_link)
    memorial_div.appendChild(container)
  }
  return memorial_div
}

/**
 * Take a node, and return a list of divs for all the photos of that animal
 * that match the username that was searched. Used for making reports of all
 * the photos in the website contributed by a single author.
 */
function nodePhotoCredits(node: PhotoGraphNode, credit: string | undefined) {
  if (!credit) return []
  const photos: EnrichedPhoto[] = []
  for (const [index, photo] of node.photos.entries()) {
    if (photo.author == credit) {
      photos.push({
        "_id": node._id,
        "author": photo.author,
        "coordinates": photo.coordinates ?? {},
        "index": index + 1,   // Natural number index
        "reference": Pandas.authorLink(photo.author, photo.source),
        "tags": [],
        "type": node.type,
        "url": photo.url
      })
    }
  }
  return photos
}

/** Format a panda credit photo into displayable content */
function pandaPhotoCreditSingle(photo: EnrichedPhoto) {
  const img_link = document.createElement('a')
  const id = photo._id
  // Link to the original instagram media
  img_link.href = url.href(photo.url)
  img_link.target = "_blank";   // Open in new tab
  const img = document.createElement('img')
  img.setAttribute("loading", "lazy")
  // Set the photo, even if it takes an extra XHR
  url.process(img, photo.url)
  img_link.appendChild(img)
  const caption_link = document.createElement('a')
  const caption = document.createElement('h5')
  caption.className = "caption pandaName"
  if (photo.type == "media") {
    const entity = Pandas.graphId<NodeMedia>(id)
    caption.innerText = Pandas.groupMediaCaption(entity, photo)
    const panda_route = entity["panda.tags"].join("/")
    caption_link.href = `#group/${panda_route}`
  } else {
    // TODO ES6: handle non-panda photos
    const animal = Pandas.graphId<NodePanda>(id)
    const info = Show.acquirePandaInfo(animal)
    caption.innerText = info.name
    caption_link.href = `#panda/${num(id)}/photo/${photo.index}`
  }
  caption_link.appendChild(caption)
  const container = document.createElement('div')
  container.className = "photoSample"
  container.appendChild(img_link)
  container.appendChild(caption_link)
  return container
}

/** Display a gallery of photos with a given tag. */
export function tagPhotos(results: QueryResult, max_hits: number, add_emoji: boolean) {
  const hit_count = results.hits.length
  // Get the first page of content
  const paging_data = tagPhotosPage(0, results, max_hits, add_emoji)
  const content_divs = paging_data.output
  // Build a summary message based on which tag_photo parser mode we have,
  // and whether we have hits or not.
  const header = tagPhotoMessage(results, hit_count)
  content_divs.unshift(header)
  return content_divs
}

/** 
 * Use a page counter to determine where in the results count to start showing
 * photos. If photos on this page < `max_hits`, hide the next page button
 */
function tagPhotosPage(
  page: number,
  results: QueryResult,
  max_hits: number,
  add_emoji: boolean
) {
  let content_divs: HTMLDivElement[] = []
  const initial_max_hits = max_hits
  const starting_point = page * Env.paging.results_count
  // Working copy of photo set, shuffled
  let page_results = results.hits.slice() as EnrichedPhoto[]
  page_results = Pandas.shuffleWithSeed(page_results, Env.paging.seed)
  page_results = page_results.slice(starting_point)
  const hit_count = page_results.length
  if (page == 0 && Env.paging.shown_pages > 1) {
    // Refresh, but show more than just the normal photo_count
    max_hits = Env.paging.shown_pages * max_hits
  }
  // Last page of content. Hide Next button
  if (hit_count <= max_hits)
    Env.paging.display_button = false
  else {
    // Limit to just photo_count of the output
    page_results = page_results.slice(0, max_hits)
    // Set callbacks for next button, and redraw footer
    Env.paging.callback.function = tagPhotosPage
    const pages_shown = initial_max_hits / Env.paging.results_count
    Env.paging.callback.arguments = [
      page + pages_shown,
      results,
      Env.paging.results_count,
      add_emoji
    ]
    Env.paging.callback.frame_id = "contentFrame"
  }
  // Redraw footer to update the paging button
  Page.footer.redraw("results")
  for (const photo of page_results) {
    if (photo.index != 0)   // Not a null photo result
      content_divs = content_divs.concat(tagPhotoSingle(photo, add_emoji))
    else {
      page_results.splice(page_results.indexOf(photo), 1)
    }
  }
  return {
    "output": content_divs
  }
}

/** 
 * Logic to determine which message to display inside the photo gallery of
 * tagged photos
 */
function tagPhotoMessage(results: QueryResult, hit_count: number) {
  let header = undefined
  if (hit_count == 0) {
    header = Show.emptyResult(Message.Text.no_subject_tag_result)
  } else if ((results.parsed == "set_tag") ||
             (results.parsed == "set_tag_subject")) {
    const tag = results.tag != undefined ? results.tag : results.query
    const ctag = Language.tagPrimary(tag)
    header = Message.tag_subject(hit_count, results.subject,
                                 Tags[ctag].emoji.join(""),
                                 ctag)
  } else if (results.parsed == "set_baby_subject") {
    const tag = results.tag != undefined ? results.tag : results.query
    const ctag = Language.tagPrimary(tag)
    header = Message.tag_subject(hit_count, results.subject,
                                 Polyglots[ctag].emoji.join(""),
                                 ctag)
  } else if (results.parsed == "set_tag_intersection") {
    const tag = results.tag != undefined ? results.tag : results.query
    const emojis = tag.split(", ").flatMap(tag => Tags[tag].emoji)
    header = Message.tag_combo(hit_count, emojis)
  } else if (results.parsed == "set_tag_intersection_subject") {
    const tag = results.tag != undefined ? results.tag : results.query
    const emojis = tag.split(", ").flatMap(tag => Tags[tag].emoji)
    header = Message.tag_combo(hit_count, emojis)
  } else {
    header = Show.emptyResult(Message.Text.no_subject_tag_result)
  }
  return header
}

/** Take a photo that matches a tag, and display it along with the tag emoji */
function tagPhotoSingle(photo: EnrichedPhoto, add_emoji: boolean) {
  const content_divs = []
  const node = Pandas.graphId<NodeMedia | NodePanda>(photo._id)
  const img_link = document.createElement('a')
  // Link to the original instagram media
  img_link.href = url.href(photo.url)
  img_link.target = "_blank"   // Open in new tab
  const img = document.createElement('img')
  img.setAttribute("loading", "lazy")
  // Set the photo, even if it takes an extra XHR
  url.process(img, photo.url)
  img_link.appendChild(img)
  const caption_link = document.createElement('a')
  const caption = document.createElement('h5')
  caption.className = "caption updateTagName"
  if (node.type == "media") {
    caption.innerText = Pandas.groupMediaCaption(node, photo)
    const panda_route = node["panda.tags"].join("/")
    caption_link.href = `#group/${panda_route}`
  } else {
    // TODO ES6: other node types
    const info = Show.acquirePandaInfo(node)
    caption.innerText = info.name
    caption_link.href = `#panda/${num(node._id)}/photo/${photo.index}`
  }
  // Prefix caption with an emoji if we can get one
  const tag_lookup = Tags[photo.tags[0]]
  if ((tag_lookup != undefined) && (add_emoji == true)) {
    const emoji = tag_lookup["emoji"]
    caption.innerText = emoji + "\xa0" + caption.innerText
  }
  caption_link.appendChild(caption)
  const container = document.createElement('div')
  container.className = "photoSample"
  container.appendChild(img_link)
  container.appendChild(caption_link)
  content_divs.push(container)
  return content_divs
}

/**
 * Make a gallery out of newly added photos, for the front page. Choose some
 * pandas from the list of updated photos at random.
 */
export function updatedNewPhotoCredits(photo_count=7) {
  const new_photos_div = document.createElement('div')
  const message = Message.new_photos()
  new_photos_div.appendChild(message)
  // Build a set of photos in the desired sort order: zoos, zoo(pandas),
  // new contributors, and finally new photos.
  const display_photos = updatedPhotoOrdering(photo_count)
  for (const photo of display_photos) {
    const img_link = document.createElement('a')
    // Link to the original instagram media
    img_link.href = url.href(photo.url)
    img_link.target = "_blank"   // Open in new tab
    const img = document.createElement('img')
    img.setAttribute("loading", "lazy")
    // Set the photo, even if it takes an extra XHR
    url.process(img, photo.url)
    img_link.appendChild(img)
    const caption_link = document.createElement('a')
    // TODO: better handling of group photos
    if (photo.type != "media")
      caption_link.href = `#panda/${num(photo._id)}/photo/${photo.index}`
    const caption = document.createElement('h5')
    caption.className = "caption updateName"
    // Color any zoo-related animals in the summary info
    if (photo.classes)
      for (let caption_class of photo.classes)
        caption.classList.add(caption_class)
    const node = Pandas.graphId<NodeMedia | NodePanda>(photo._id)
    let updateName = undefined
    if (node.type == "media") {
      updateName = Pandas.groupMediaCaption(node, photo)
      const panda_route = node["panda.tags"].join("/")
      caption_link.href = `#group/${panda_route}`
    } else {
      // TODO ES6: do specific types
      const info = Show.acquirePandaInfo(node)
      updateName = info.name
    }
    if ("name_icon" in photo)
      updateName = `${photo.name_icon} ${updateName}`
    caption.innerText = updateName
    const author = document.createElement('h5')
    // Not separate links like the front page header credits
    author.className = "caption updateAuthorCredit"
    const author_span = document.createElement('span')
    if ("credit_icon" in photo) {
      author_span.innerText = photo.credit_icon + "\xa0" + photo.author
      caption.classList.add("newContributor")
    }
    else
      author_span.innerText = Emoji.camera + "\xa0" + photo.author
    author.appendChild(author_span)
    caption_link.appendChild(caption)
    caption_link.appendChild(author)
    const container = document.createElement('div')
    container.className = "photoSample"
    container.appendChild(img_link)
    container.appendChild(caption_link)
    new_photos_div.appendChild(container)
  }
  return new_photos_div
}

/** 
 * Enforce the photo ordering for photos in the updates list, and select not
 * the complete set of updates/pandas/zoos, but just a single photo for each.
 */
function updatedPhotoOrdering(photo_count: number) {
  // New zoo photos. Include only if there are current pandas at this zoo
  // that have at least one photo. Take no more zoo photos than we have
  // budgeted to show in this section
  const zoo_locators = P.db._updates.entities
    .filter(locator => locator.indexOf("zoo.") == 0)
  const zoo_photos = Pandas.uniqueField(Pandas.locatorsToPhotos(zoo_locators), "_id")
    .filter(photo => {
      const pandas = Pandas.searchPandaZoo(photo._id)
      .filter(panda => "photos" in panda)
      return pandas.length > 0
    }).filter(photo => {
      return (!Object.keys(Defaults.authors).includes(photo.author))
    })
  let zoo_chosen = Pandas.randomChoice(zoo_photos, photo_count)
  zoo_chosen = Pandas.sortPhotosByName(zoo_chosen)
  // Get the total count of authors for all photos in the updates list
  const all_locators = distinct(
    [...P.db._updates.photos, ...P.db._updates.authors, ...P.db._updates.entities])
  const author_count =
    Pandas.uniqueField(Pandas.locatorsToPhotos(all_locators), "author").length
  // Photos from new contributors just for pandas, not for zoos
  const author_locators = P.db._updates.authors
  const author_photos_all = Pandas.locatorsToPhotos(author_locators)
    .filter(function(photo) {
      return (!Object.keys(Defaults.authors).includes(photo.author))
    })
  const author_photos = Pandas.uniqueField(author_photos_all, "_id")
  let author_chosen = author_photos.slice()
  author_chosen = author_chosen.filter(photo => photo.type != "zoo")
  author_chosen = Pandas.randomChoice(author_chosen, photo_count)
  if (author_chosen.length > 3 && author_count > 1) {
    // If too many photos from multiple new authors, take one per author
    author_chosen = Pandas.uniqueField(author_chosen, "author")
  }
  author_chosen = Pandas.sortPhotosByName(author_chosen)
  // Photos of newly introduced pandas
  const new_panda_locators = P.db._updates.entities
    .filter(locator => locator.indexOf("panda.") == 0)
    .filter(locator => (!author_locators.includes(locator)))
  const new_panda_photos = 
    Pandas.uniqueField(Pandas.locatorsToPhotos(new_panda_locators), "_id")
      .filter(function(photo) {
        return (!Object.keys(Defaults.authors).includes(photo.author))
      })
  let new_panda_chosen = Pandas.randomChoice(new_panda_photos, photo_count)
  new_panda_chosen = Pandas.sortPhotosByName(new_panda_chosen)
  // New pandas, or new panda group photos
  const panda_locators = P.db._updates.entities
    .filter(locator => (!zoo_locators.includes(locator)))
  const panda_photos = Pandas.uniqueField(Pandas.locatorsToPhotos(panda_locators), "_id")
  // Remaining new photos for exisitng pandas. If any photo locators also describe 
  // a new author/new entity, only display those in their own section. Filter them out here.
  const update_locators = P.db._updates.photos
    .filter(locator => (!P.db._updates.entities.includes(locator)))
    .filter(locator => (!P.db._updates.authors.includes(locator)))
    .filter(locator => (!locator.includes("zoo.")))
  let update_photos =
    Pandas.uniqueField(Pandas.locatorsToPhotos(update_locators), "_id")
      .filter(function(photo) {
        return (!Object.keys(Defaults.authors).includes(photo.author))
      })
  // Now construct the list of photos. For each zoo in alphabetical order, find any
  // pandas in the panda list for that zoo, with priority to photos from new contributors.
  // Then display those pandas in alphabetical order. Once we're out of zoos and pandas,
  // display remaining new pandas from the update_photos list in alphabetical order.
  const output_photos = []
  const all_zoo_pandas = []
  const zoo_classes = ["one", "two", "three", "four"]
  let zoo_class_index = 0
  for (const zoo_photo of zoo_chosen) {
    if (photo_count == 0) {
      return output_photos
    }
    // New author added, so make sure it gets the giftwrap
    if (author_photos_all.map(photo => photo.author).includes(zoo_photo.author)) {
      zoo_photo.credit_icon = Emoji.giftwrap   // new panda and author!
    }
    // Give it giftwrap if only one photo attributed to this author
    if (P.db._photo.credit[zoo_photo.author] == 1) {
      zoo_photo.credit_icon = Emoji.giftwrap
    }
    const class_list = ["zoo", zoo_classes[zoo_class_index % zoo_classes.length]]
    zoo_photo.classes = class_list
    output_photos.push(zoo_photo)
    // Display updated photos for animals at this zoo first
    const zoo_panda_ids = Pandas.searchPandaZoo(zoo_photo._id).map(panda => panda._id)
    let zoo_pandas = author_photos.concat(panda_photos).concat(update_photos)
      .filter(panda => zoo_panda_ids.includes(panda._id))
      .filter(function(panda) {
        // If the commitdate of the animal isn't recent, it's not new and
        // shouldn't be listed in the new zoo info, or with a heart panel
        const currenttime = new Date().getTime()
        const commitdate = Pandas.graphId<NodePanda>(panda._id).commitdate   // TODO: fix
        const committime = new Date(commitdate).getTime()
        const ms_per_week = 1000 * 60 * 60 * 24 * 7
        return (currenttime - committime > ms_per_week)
      })
    zoo_pandas = Pandas.uniqueField(zoo_pandas, "_id")
    zoo_pandas = Pandas.sortPhotosByName(zoo_pandas)
    for (const zoo_panda of zoo_pandas) {
      zoo_panda.name_icon = Emoji.profile   // heart_panel
      if (author_photos_all.map(photo => photo.author).includes(zoo_panda.author)) {
        zoo_panda.credit_icon = Emoji.giftwrap   // new panda and author!
      }
      // Give it giftwrap if only one photo attributed to this author
      if (P.db._photo.credit[zoo_panda.author] == 1) {
        zoo_panda.credit_icon = Emoji.giftwrap
      }
      zoo_panda.classes = class_list
      output_photos.push(zoo_panda)
      all_zoo_pandas.push(zoo_panda)
      photo_count = photo_count - 1
    }
    photo_count = photo_count - 1
    zoo_class_index = zoo_class_index + 1
  }
  for (const author_photo of author_chosen) {
    if (photo_count == 0) {
      return output_photos
    }
    const all_zoo_panda_ids = all_zoo_pandas.map(x => x._id)
    if (all_zoo_panda_ids.includes(author_photo._id)) {
      // Zoo pandas don't show in the new authors section
      continue
    }
    // New panda added, so make sure it gets the heart icon
    if ((panda_photos.map(panda => panda._id).includes(author_photo._id)) &&
        (!author_photo._id.startsWith("media"))) {
      author_photo.name_icon = Emoji.profile
    }
    author_photo.credit_icon = Emoji.giftwrap
    output_photos.push(author_photo)
    photo_count = photo_count - 1
  }
  for (const new_panda_photo of new_panda_chosen) {
    if (photo_count == 0) {
      return output_photos
    }
    const all_zoo_panda_ids = all_zoo_pandas.map(x => x._id)
    const new_panda_photo_id = new_panda_photo._id
    if (all_zoo_panda_ids.includes(new_panda_photo_id)) {
      // Zoo pandas don't show in the new authors section
      continue
    }
    // New panda added, so make sure it gets the heart icon
    new_panda_photo.name_icon = Emoji.profile
    output_photos.push(new_panda_photo)
    photo_count = photo_count - 1
  }
  // If the author or entity photos have animals represented in the other
  // update photos, remove them from the update photos to get a broader set of
  // animals shown.
  update_photos = update_photos.filter(photo => 
    (!author_photos.concat(panda_photos)
      .map(others => others._id)
      .includes(photo._id)))
  let update_chosen = Pandas.randomChoice(update_photos, photo_count)
  update_chosen = Pandas.sortPhotosByName(update_chosen)
  for (const update_photo of update_chosen) {
    if (photo_count == 0) {
      return output_photos
    }
    output_photos.push(update_photo)
    photo_count = photo_count - 1
  }
  // If somehow we didn't exhaust the entire possible set of photos already
  return output_photos
}

function zooPhotoCreditSingle(photo: EnrichedPhoto) {
  const index = photo.index
  const img_link = document.createElement('a')
  const id = photo._id
  const entity = Pandas.graphId<NodeZoo>(id)
  const info = Show.acquireZooInfo(entity)
  // Link to the original instagram media
  img_link.href = url.href(photo.url)
  img_link.target = "_blank"   // Open in new tab
  const img = document.createElement('img')
  img.setAttribute("loading", "lazy")
  // Set the photo, even if it takes an extra XHR
  url.process(img, photo.url)
  img_link.appendChild(img)
  const caption_link = document.createElement('a')
  caption_link.href = `#zoo/${id}/photo/${index}`
  const caption = document.createElement('h5')
  caption.className = "caption zooName"
  caption.innerText = info.name
  caption_link.appendChild(caption)
  const container = document.createElement('div')
  container.className = "photoSample"
  container.appendChild(img_link)
  container.appendChild(caption_link)
  return container
}

export function pumpkin(photo_count=5) {
  const pumpkin_div  = document.createElement('div')
  const message = Message.trick_or_treat()
  pumpkin_div.appendChild(message)
  const animals_photos = Pandas.searchPandaAnyPhotoMedia()
  const photos =
    Pandas.searchPhotoTags(animals_photos, ["pumpkin", "portrait"], "intersect", "none")
  for (const photo of Pandas.randomChoice(photos, photo_count)) {
    const img_link = document.createElement('a')
    // Link to the original instagram media
    img_link.href = `#panda/${num(photo._id)}/photo/${photo.index}`
    const img = document.createElement('img')
    img.setAttribute("loading", "lazy")
    // Set the photo, even if it takes an extra XHR
    url.process(img, photo.url)
    img_link.appendChild(img)
    // Animal name
    const name_caption_link = document.createElement('a')
    name_caption_link.href = `#panda/${num(photo._id)}/photo/${photo.index}`
    const name_caption = document.createElement('h5')
    name_caption.className = "caption updateName halloweenMessage"
    const name_caption_span = document.createElement('span')
    const node = Pandas.graphId<NodeMedia | NodePanda>(photo._id)
    let updateName = undefined
    if (node.type == "media") {
      updateName = Pandas.groupMediaCaption(node, photo)
      const panda_route = node["panda.tags"].join("/")
      name_caption_link.href = `#group/${panda_route}`
    } else {
      // TODO ES6: correctly support many types here
      const info = Show.acquirePandaInfo(node)
      updateName = info.name
    }
    name_caption_span.innerText = updateName
    name_caption.appendChild(name_caption_span)
    name_caption_link.appendChild(name_caption)
    // Link to the original instagram media
    const credit_caption_link = document.createElement('a')
    credit_caption_link.href = url.href(photo.url)
    credit_caption_link.target = "_blank"   // Open in new tab
    const credit_caption = document.createElement('h5')
    credit_caption.className = "caption updateAuthor halloweenMessage"
    const credit_caption_span = document.createElement('span')
    credit_caption_span.innerText = `${Emoji.camera} ${photo.author}`
    // TODO: condenser
    credit_caption.appendChild(credit_caption_span)
    credit_caption_link.appendChild(credit_caption)
    const container = document.createElement('div')
    container.className = "photoSample quarterPage"
    container.appendChild(img_link)
    container.appendChild(name_caption_link)
    container.appendChild(credit_caption_link)
    pumpkin_div.appendChild(container)
  }
  return pumpkin_div
}

/**
 * Slightly more general than the pumpkin function, but doesn't take the
 * special message styles yet. Iterate on this until it can be a _front page
 * gallery_ generator for anything I might want.
 */
export function taglist(
  photo_count=5,
  taglist: string[],
  message_function: (...args: unknown[]) => HTMLDivElement
) {
  const div = document.createElement('div')
  const message = message_function()
  div.appendChild(message)
  const animals_photos = Pandas.searchPandaAnyPhotoMedia()
  const photos =
    Pandas.searchPhotoTags(animals_photos, taglist, "intersect", "none")
  for (const photo of Pandas.randomChoice(photos, photo_count)) {
    const img_link = document.createElement('a')
    // Link to the original instagram media
    img_link.href = url.href(photo.url)
    const img = document.createElement('img')
    img.setAttribute("loading", "lazy")
    // Set the photo, even if it takes an extra XHR
    url.process(img, photo.url)
    img_link.appendChild(img)
    // Animal name
    const name_caption_link = document.createElement('a')
    const name_caption = document.createElement('h5')
    name_caption.className = "caption updateName"
    const name_caption_span = document.createElement('span')
    const node = Pandas.graphId<NodePanda | NodeMedia>(photo._id)
    let updateName: string
    if (node.type == "media") {
      updateName = Pandas.groupMediaCaption(node, photo)
      const panda_route = node["panda.tags"].join("/")
      name_caption_link.href = `#group/${panda_route}`
    } else {
      const info = Show.acquirePandaInfo(node as NodePanda)
      updateName = info.name
      name_caption_link.href = `#panda/${num(photo._id)}/photo/${photo.index}`
    }
    name_caption_span.innerText = updateName
    name_caption.appendChild(name_caption_span)
    name_caption_link.appendChild(name_caption)
    // Link to the original instagram media
    const credit_caption_link = document.createElement('a')
    credit_caption_link.href = url.href(photo.reference)
    credit_caption_link.target = "_blank"   // Open in new tab
    const credit_caption = document.createElement('h5')    
    credit_caption.className = "caption updateAuthor"
    const credit_caption_span = document.createElement('span')
    credit_caption_span.innerText = `${Emoji.camera} ${photo.author}`
    // TODO: condenser
    credit_caption.appendChild(credit_caption_span)
    credit_caption_link.appendChild(credit_caption)
    const container = document.createElement('div')
    container.className = "photoSample quarterPage"
    container.appendChild(img_link)
    container.appendChild(name_caption_link)
    container.appendChild(credit_caption_link)
    div.appendChild(container)
  }
  return div
}
