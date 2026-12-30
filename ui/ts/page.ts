import { isEmpty, num } from '@redpanda-lineage/data/export'
import Env from '@redpanda-lineage/ui/environment'
import * as Gallery from '@redpanda-lineage/ui/gallery'
import * as Geo from '@redpanda-lineage/ui/geolocate'
import { mediaQuery, shrinkNames } from '@redpanda-lineage/ui/layout'
import { Gui, Tags } from '@redpanda-lineage/ui/lookup'
import * as Message from '@redpanda-lineage/ui/message'
import * as Options from '@redpanda-lineage/ui/options'
import P, * as Pandas from '@redpanda-lineage/ui/pandas'
import * as Query from '@redpanda-lineage/ui/query'
import * as Show from '@redpanda-lineage/ui/show'

/** 
 * Module for rendering all sectional pages of redpandafinder, some of which
 * are smaller modes with their own encapsulated state.
 */

/**
 * Manage the background color of the page. Profiles/Results page have different 
 * colors. This mostly impacts how things look when you try and scroll on mobile
 * and you reach the end of touch-scrolling content.
 */
export function color(class_name: string) {
  const body = document.getElementsByTagName('body')[0]
  body.classList.remove("results")
  body.classList.remove("profile")
  body.classList.add(class_name)
}

/** 
 * Redraw page after an updateLanguage event or similar. Redisplay results in
 * the correct language, but only if the Pandas content has already loaded.
 * 
 * TODO: rewrite this logic to be less tied to results/profile callback checks
 */
export function redraw(callback?: Function) {
  if (callback == undefined)
    return
  if ((window.location.hash.length > 0) &&
      (isEmpty(P.db) == false) &&
      (callback == results.render)) {
    callback()
  }
  // Redisplay profile info in the correct language, but only if the Pandas
  // content has already been loaded.
  if ((window.location.hash.length > 0) &&
      (isEmpty(P.db) == false) &&
      (callback == profile.render)) {
    callback()
  }
  if ((window.location.hash.length > 0) &&
      (isEmpty(P.db) == false) &&
      (callback == media.render)) {
    callback()
  }
  // For non-panda-results page, don't worry if the database is there or not
  if ((window.location.hash.length > 0) && 
      (callback != results.render) && 
      (callback != profile.render) &&
      (callback != media.render) &&
      (callback != links.render)) {
    callback()
  }
  if ((window.location.hash.length == 0) &&
      (isEmpty(P.db) == false) &&
      (callback == home.render)) {
    callback()
  }
}

/** 
 * Logic related to the "About" page. This loads language-specific static
 * content using an XHR. Like all objects representing page state, this is a
 * singleton object for the current browser tab.
 */
interface AboutPage {
  /** The page body to render or restore for the About page */
  content: HTMLDivElement | null,
  /** Language the current page is displayed in */
  language: Language,
  /** Event representing the About page was successfully fetched */
  loaded: Event
}
class AboutPage {
  loaded = new Event('about_loaded')

  /** 
   * Fetch the about page contents, and add the event listeners for how section
   * buttons load different parts of the about page.
   */
  fetch() {
    const fetch_url = `/fragments/${Env.language}/about.html`
    const request = new XMLHttpRequest()
    request.open('GET', fetch_url)
    request.responseType = 'document'
    request.send()
    request.onload = () => {
      const response = request.response as Document
      this.content = response.querySelector<HTMLDivElement>('#contentFrame')
      this.language = Env.language   // Language the content was loaded in
      window.dispatchEvent(this.loaded)   // Report the data has loaded
    }
  }

  /** Find all image links on instagram, and replace their URIs with fetches */
  fetchImages() {
    // TODO ES6: get rid of this code and replace with direct image links
    const replace_images =
      document.getElementsByClassName("replace") as HTMLCollectionOf<HTMLImageElement>
    for (const img of replace_images) {
      if (img.src.startsWith("https://www.instagram.com/p/")) {
        const shortcode = img.src.split("/")[4];
        const size = img.src.split("/")[6].split("=")[1]
        const ig_url = `ig://${shortcode}/${size}`
        Gallery.url.process(img, ig_url)
      }
    }
  }

  /** 
   * The about page hashchange results in needing to draw or fetch the page
   * initialize its menus, or at the very least, scroll to the top of the page
   */
  hashchange = () => {
    if ((this.language != Env.language) && (this.language != undefined))
      this.fetch()
    else {
      this.render()
      // Add event listeners to the newly created About page buttons
      this.sectionButtonEventHandlers()
      // Display correct subsection of the about page (class swaps)
      // Default: usage instructions appear non-hidden.
      this.sectionShow(window.sessionStorage.getItem("aboutPageMenu"))
      // Determine desktop or mobile, and display relevant instructions
      this.instructions()
      mediaQuery().addEventListener("change", this.instructions)
      // Add a tag list
      this.tags()
      Env.current = this.render
    }
    window.scrollTo(0, 0)  // Go to the top of the page
  }

  /** 
   * Use media queries to determine whether to display instructions for mobile
   * visitors or for PC visitors
   */
  instructions() {
    const desktopInstructions =
      document.querySelector<HTMLDivElement>(".pandaAbout.onlyDesktop")
    const mobileInstructions =
      document.querySelector<HTMLDivElement>(".pandaAbout.onlyMobile")
    if (desktopInstructions && mobileInstructions) {
      if (mediaQuery().matches) {
        desktopInstructions.style.display = "none"
        mobileInstructions.style.display = "block"
      } else {
        mobileInstructions.style.display = "none"
        desktopInstructions.style.display = "block"
      }
    }
  }

  /** 
   * Displays the about page when the button is clicked. Load content from a
   * static file based on the given language, and display it in a frame with
   * `#contentFrame.about`. By defining as an arrow function, we guarantee
   * `this` is scoped to the `AboutPage` class if invoked as a callback.
   */
  render = () => {
    // No need for media paging on the about page
    Env.paging.display_button = false
    // Direct link / server refresh, or language change event
    if (!this.language || this.language != Env.language)
      this.fetch()
    else {
      this.sectionMenuDefaults()   // Initialize submenus if necessary
      if (this.content)
        document.getElementById('contentFrame')?.replaceWith(this.content)
      footer.redraw("results")
    }
    Show.resultsMenus.language()
    Show.aboutMenu.render()
    Show.resultsPage.searchBar()   // Ensure the search bar comes back
    color("results")
    // Re-enable scroll restoration for just the about page
    if (history.scrollRestoration) {
      history.scrollRestoration = 'auto'
    }
  }

  /**
   * When someone clicks the about button, either show the about page, or
   * return to the last page shown before the about page
   */
  routing() {
    if (Env.current == this.render) {
      // Check the last query done and return to it, if it was a query
      if (routes.fixed.includes(Env.lastSearch) == false)
        window.location.href = Env.lastSearch
      else
        window.location.href = "#home"
    } else {
      // Only save the last page if it wasn't one of the other fixed buttons
      if (routes.fixed.includes(window.location.hash) == false)
        Env.lastSearch = window.location.hash
      window.location.href = "#about"
    }
  }

  /** 
   * Hydrate the section buttons on the About page, to change between a
   * handful of section views with different information
   */
  sectionButtonEventHandlers() {
    const buttons = Array.from(document.querySelectorAll(".sectionButton"))
    buttons.forEach(button => button.addEventListener('click', () => {
      const show_section_id = button.id.split("_")[0]
      this.sectionShow(show_section_id)
      // TODO: set new uri representing sub-page
      // Set subMenu state, to to validate what page to show and how the menu
      // will be colored.
      window.sessionStorage.setItem("aboutPageMenu", show_section_id)
    }))
  }

  /**
   * Use session storage (lost when browser closes) for menu state.
   *  "aboutPageMenu" can be set to (usage|pandas|contributions)
   */
  sectionMenuDefaults() {
    if (window.sessionStorage.getItem("aboutPageMenu") == null) {
      window.sessionStorage.setItem("aboutPageMenu", "usageGuide")
    }
  }

  /** 
   * For pages with hidden sections, get a list of the section containers, and
   * hide all of them but the one provided. This requires an id convention
   * where sections are id'ed `name` and the buttons that activate those
   * sections are id'ed `name_button`
   */
  sectionShow(section_id: string | null) {
    if (section_id == null) {
      this.sectionMenuDefaults()
      section_id = window.sessionStorage.getItem("aboutPageMenu") as string
    }
    const desired = document.getElementById(section_id)
    const desired_button = document.getElementById(`${section_id}_button`)
    // Find currently shown section and hide it
    const sections = document.getElementsByClassName("section")
    const shown = Array.from(sections)
      .filter(el => el.classList.contains("hidden") == false)
      .shift()
    // Turn off the existing shown section, and "unselect" its button
    if (shown != undefined) {
      const shown_button = document.getElementById(`${shown.id}_button`)
      shown.classList.add("hidden")
      shown_button?.classList.remove("selected")
    }
    // Remove the hidden class on the desired section, and "select" its button
    desired?.classList.remove("hidden")
    desired_button?.classList.add("selected")
    // Fetch images from IG if necessary
    this.fetchImages()
  }

  /** 
   * Take all available tags for this language, and draw a sorted list of tags
   * by the current `this.language`
   */
  tags() {
    const container = document.querySelector<HTMLDivElement>(".pandaAbout.aboutTags")
    // Incorrect call, so nothing to do
    if (!container)
      return
    // The tag menu already exists, so we're good to go
    if (container.hasChildNodes() == true)
      return
    const tagList = document.createElement('ul')
    tagList.classList.add("tagList")
    tagList.classList.add("multiColumn")
    const tagKeys: (keyof TagSet)[] = Object.keys(Tags)
    const primaryTags: Record<keyof TagSet, keyof TagSet> = {}
    for (const key of tagKeys) {
      const primaryTag = Tags[key][this.language][0]
      // Index by primaryTag, while the value is the key to the tagList
      primaryTags[primaryTag] = key
    }
    const sortedTags = Object.keys(primaryTags).sort()
    for (const thisTag of sortedTags) {
      const lookup = primaryTags[thisTag]
      const thisEmoji = Tags[lookup]["emoji"]
      const tagLi = document.createElement('li')
      const tagLink = document.createElement('a')
      tagLink.href = `#query/${thisTag}`
      tagLink.innerText = `${thisEmoji} ${thisTag}`
      tagLi.appendChild(tagLink)
      tagList.appendChild(tagLi)
    }
    container.appendChild(tagList)
  }
}

/**
 * Singleton class representing the About page with settings for which
 * submenu of the About page was last viewed.
 */
export const about = new AboutPage()

class FooterComponent {
  /** Add or refresh the footer at the bottom of the page */
  redraw(page_mode="results") {
    const body = document.getElementsByTagName('body')[0]
    const footer_test = document.getElementById("footer")
    if (footer_test == null) {
      // No footer exists, and no bottom menu either. Add both
      const footer = this.render(Env.language, page_mode)
      const bottomMenu = (page_mode == "profile")
        ? Show.profileMenus.bottom.render()
        : Show.resultsMenus.bottom.render()
      body.appendChild(bottomMenu)
      body.appendChild(footer)
    } else {
      // Redraw the footer for language event changes
      const footer = this.render(Env.language, page_mode)
      const bottomMenu = (page_mode == "profile")
        ? Show.profileMenus.bottom.render()
        : Show.resultsMenus.bottom.render()
      // If bottom menu isn't there, add it
      if (footer_test.previousElementSibling &&
          footer_test.previousElementSibling.id != "pageBottom")
        body.insertBefore(bottomMenu, footer_test)
      // Replace footer menu itself
      body.replaceChild(footer, footer_test)
    }
  }

  /** Remove the footer and bottom menu if returning to the home page */
  remove() {
    const body = document.getElementsByTagName('body')[0]
    const footer_test = body.lastElementChild
    if (footer_test && footer_test.id == "footer") {
      // TODO: top and bottom menu operations should be by id
      const bottomMenu_test = document.getElementsByClassName("bottomMenu")[0]
      body.removeChild(bottomMenu_test)
      body.removeChild(footer_test)
    }
  }

  /** Draw a footer with the correct language and color (class) */
  render(language: Language, class_name: string) {
    const p = document.createElement('p')
    const rpn_url = "https://www.redpandanetwork.org"
    const rpn_logo_link = document.createElement('a')
    rpn_logo_link.href = rpn_url
    rpn_logo_link.target = "_blank"
    rpn_logo_link.rel = "noopener noreferrer"
    const rpn_logo = document.createElement('img')
    rpn_logo.className = "footerRpnLogo"
    rpn_logo.src = "images/rpn-logo.png"
    rpn_logo_link.appendChild(rpn_logo)
    p.appendChild(rpn_logo_link)
    // TODO-UI: generalize how duplicate whitespace and newlines are stripped
    let splitMessage = [Message.Text.footer[language]]
    const splitTokens = [
      '<INSERTLINK_RPN>',
      '<INSERTLINK_RPF>',
      '<INSERTLINK_WASHIMUMU>',
      '<INSERTLINK_WUMPWOAST>'
    ]
    splitTokens.forEach((token: string, index: number) => {
      const splitSection = splitMessage[index].split(token)
      splitMessage = (index == 0)
        ? splitSection
        : splitMessage.slice(0, index).concat(splitSection)
    })
    // Now reassemble the text with links inside. TODO: rewrite as JSX
    p.appendChild(document.createTextNode(
      splitMessage[0].replaceAll(/\s+/g, " ")))
    const rpn = document.createElement('a')
    rpn.href = rpn_url
    rpn.target = "_blank"   // Open link in a new tab
    // Security best practice: prevent access to window.opener
    rpn.rel = "noopener noreferrer"
    rpn.innerText = Gui.footerLink_rpn[language]
    p.appendChild(rpn)
    p.appendChild(document.createTextNode(
      splitMessage[1].replaceAll(/\s+/g, " ")))
    const rpf = document.createElement('a')
    rpf.href = "https://github.com/wwoast/redpanda-lineage"
    rpf.target = "_blank"   // Open link in a new tab
    // Security best practice: prevent access to window.opener
    rpf.rel = "noopener noreferrer"
    rpf.innerText = Gui.footerLink_rpf[language]
    p.appendChild(rpf)
    p.appendChild(document.createTextNode(
      splitMessage[2].replaceAll(/\s+/g, " ")))
    const washimumu = document.createElement('a')
    washimumu.href = `https://ressapanda.com/${Env.language}`
    washimumu.target = "_blank"
    washimumu.rel = "noopener noreferrer"
    washimumu.innerText = Gui.footerLink_washimumu[language]
    p.appendChild(washimumu)
    p.appendChild(document.createTextNode(
      splitMessage[3].replaceAll(/\s+/g, " ")))
    const wumpwoast = document.createElement('a')
    wumpwoast.href = `https://www.instagram.com/wumpwoast`
    wumpwoast.target = "_blank"
    wumpwoast.rel = "noopener noreferrer"
    wumpwoast.innerText = Gui.footerLink_wumpwoast[language]
    p.appendChild(wumpwoast)
    if (splitMessage.length > 4)
      p.appendChild(document.createTextNode(
        splitMessage[4].replaceAll(/\s+/g, " ")))
    const shrinker = document.createElement('div')
    shrinker.className = "shrinker"
    shrinker.appendChild(p)
    const footer = document.createElement('div')
    footer.className = "footer"
    footer.classList.add(class_name)
    footer.id = "footer"
    footer.appendChild(shrinker)
    return footer
  }
}

/**
 * Singleton class representing the Footer that gets drawn at the bottom of
 * most (but not all) modes for redpandafinder.
 */
export const footer = new FooterComponent()

/** Logic for drawing the redpandafinder landing page. */
class HomePage {
  /** 
   * Render an instance of the redpandafinder landing/home page with
   * randomized content from the `redpanda.json` database. By defining as an
   * arrow function, we guarantee `this` is scoped to the `HomePage` class if
   * invoked as a callback.
   */
  render = () => {
    // No need for paging on the home page
    Env.paging.display_button = false
    // Output just the base search bar with no footer.
    const old_content = document.getElementById('contentFrame')
    Show.resultsMenus.language()
    Show.landingMenus.top.render()
    // Special homepage headers
    if (isEmpty(P.db) == false) {
      const new_content = document.createElement('div')
      new_content.className = "results birthdayPandas"
      new_content.id = "contentFrame"
      // Halloween
      // const halloween = Gallery.pumpkin(3)
      // new_content.appendChild(halloween);
      // Kin Gin special
      // const kingin =
      //   Gallery.memorialPhotoCreditsGroup("media.7.gin-kin", ["panda.22", "panda.17"], 3)
      // new_content.appendChild(kingin)
      // Current memorials
      const memorial_ids = ["panda.93", "panda.294", "panda.1415", "panda.330"]
      if (!Options.Data.hideDeadPandas) {
        const departed = Gallery.memorialPhotoCredits(memorial_ids, 3, Message.memorial)
        new_content.appendChild(departed)
      }
      // Please remember these pandas
      // const memorial = 
      //   Gallery.memorialPhotoCredits(["panda.59"], 3, Message.missing_you)
      // new_content.appendChild(memorial)
      // Birthday logic
      const min_photo_count = 3
      const max_birthday_animals = 5
      const birthday_count =
        Pandas.searchBirthdayToday(true, min_photo_count).length
      if (birthday_count > 0) {
        const birthday = Gallery.birthdayPhotoCredits(min_photo_count, max_birthday_animals)
        new_content.appendChild(birthday)
      }
      // Special galleries
      if (birthday_count + memorial_ids.length < 2) {
        const special_galleries = this.special_galleries()
        new_content.appendChild(special_galleries)
      }
      const nearby = Message.findNearbyZoo()
      new_content.appendChild(nearby)
      const new_photos = Gallery.updatedNewPhotoCredits()
      new_content.appendChild(new_photos)
      old_content?.replaceWith(new_content)
      shrinkNames()
      footer.redraw("landing")
    } else {
      const new_content = document.createElement('img')
      new_content.src = "images/jiuzhaigou.jpg"
      new_content.className = "fullFrame"
      new_content.id = "contentFrame"
      old_content?.replaceWith(new_content)
      footer.remove()
    }
    Show.resultsPage.searchBar()   // Ensure the search bar comes back
    color("results")
    window.scrollTo(0, 0)   // Scroll to the top of the page
  }

  /**
   * Front page galleries to use whenever there are not lots of other
   * content to display.
   * TODO: for memorials, use Option.Data to hide this
   */
  special_galleries() {
    const date = new Date()
    const choice = Env.paging.seed
    if (date.getDay() == choice % 7) {
      // Sunday has a special memorial
      return this.special_memorial()
    } else {
      return this.special_tag_galleries()
    }
  }

  /** Special memorials that are important to redpandafinder */
  special_memorial() {
    const choice = Env.paging.seed
    if (choice % 7 == 0) {
      const laila = Gallery.memorialPhotoCredits(["panda.60"], 3, Message.missing_you)
      return laila
    } else if (choice % 5 == 0) {
      const kokin = Gallery.memorialPhotoCredits(["panda.23"], 3, Message.missing_you)
      return kokin
    } else if (choice % 3 == 0) {
      const hokuto = Gallery.memorialPhotoCredits(["panda.58"], 3, Message.missing_you)
      return hokuto
    } else {
      // Group memorial for Kin and Gin, temporarily Hokuto
      const kingin =
        Gallery.memorialPhotoCreditsGroup("media.7.gin-kin", ["panda.22", "panda.17"], 3)
      return kingin
    }
  }

  /** Tag-based special galleries */
  special_tag_galleries() {
    const special_galleries = [
      {
        "message": Message.lunch_time,
        "photo_count": 3,
        "taglist": ["bamboo", "bite", "portrait"],
      },
      {
        "message": Message.lunch_time,
        "photo_count": 3,
        "taglist": ["apple time", "dish", "portrait"]
      },
      {
        "message": Message.lunch_time,
        "photo_count": 3,
        "taglist": ["apple time", "portrait", "snow"]
      },
      {
        "message": Message.autumn,
        "photo_count": 3,
        "taglist": ["autumn", "portrait"]
      },
      {
        "message": Message.baby_photos,
        "photo_count": 3,
        "taglist": ["baby", "portrait"]
      }
    ]
    const choice = Env.paging.seed % special_galleries.length
    const special = Gallery.taglist(
      special_galleries[choice].photo_count,
      special_galleries[choice].taglist,
      special_galleries[choice].message)
    return special
  }
}

/** Singleton class representing the Home / landing page for redpandafinder */
export const home = new HomePage()

interface LinksPage {
  /** The page body to render or restore for the Links page */
  content: HTMLDivElement
}
/** Logic related to the Links page. */
class LinksPage {
  /**
   * The links page hashchange results in needing to draw or fetch the links
   * page and initialize its menus, or at the very least, scroll to the top.
   */
  hashchange = () => {
    this.render()
    Env.current = this.render
    window.scrollTo(0, 0)   // Go to the top of the page
  }

  /** 
   * By defining as an arrow function, we guarantee `this` is scoped to the
   * `LinksPage` class if invoked as a callback.
   */
  render = () => {
    // No need for paging on the links page
    Env.paging.display_button = false
    // Initialize submenus if necessary
    this.sectionMenuDefaults()
    const chosen = window.sessionStorage.getItem("linksPageMenu") as string
    this.content = Show.linksPage.body(chosen)
    document.getElementById('contentFrame')?.replaceWith(this.content)
    // Add event listeners to the newly created Links page buttons
    this.sectionButtonEventHandlers()
    footer.redraw("results")
    Show.resultsMenus.language()
    Show.linksMenus.top.render()
    Show.resultsPage.searchBar()   // Ensure the search bar comes back
    color("results")
  }

  /** Handle when someone clicks the links button */
  routing() {
    if (Env.current == this.render) {
      // Check the last query done and return to it, if it was a query
      if (routes.fixed.includes(Env.lastSearch) == false)
        window.location.href = Env.lastSearch
      else
        window.location.href = "#home"
    } else {
      // Only save the last page if it wasn't one of the other fixed buttons
      if (!routes.fixed.includes(window.location.hash)) {
        Env.lastSearch = window.location.hash
      }
      window.location.href = "#links"
    }
  }

  sectionButtonEventHandlers() {
    // Find all button subelements of the menu
    const buttons = Array.from(document.getElementsByClassName("sectionButton"))
    // For each button, add an event handler to show the section
    // related to the button's id. Example:
    //    redPandaCommunity_button => shows redPandaCommunity page
    buttons.forEach(button => button.addEventListener('click', () => {
      const old_section = window.sessionStorage.getItem("linksPageMenu") as string
      const show_section_id = button.id.split("_")[0]
      // Draw new links page content, and erase the old
      this.content = Show.linksSections[show_section_id]()
      const old_content = document.getElementById(old_section)
      // Erase the old content and bring the new content into the page
      if (old_content) {
        old_content.replaceWith(this.content)
        window.sessionStorage.setItem("linksPageMenu", show_section_id)
        const old_button = document.getElementById(`${old_section}_button`)
        button.classList.add("selected")
        old_button?.classList.remove("selected")
      }
    }))
  }

  /**
   * Use session storage (lost when browser closes) for menu state.
   *   "linksPageMenu" can be set to (community|zoos|friends)
   */
  sectionMenuDefaults() {
    if (window.sessionStorage.getItem("linksPageMenu") == null) {
      window.sessionStorage.setItem("linksPageMenu", "redPandaCommunity")
    }
  }
}

/** Singleton class representing the Links pagefor redpandafinder */
export const links = new LinksPage()

/**
 * The media page displays group photos for an individual panda. It's part of
 * the "profile" group of pages that show information about a specific animal.
 */
class MediaPage {
  /** 
   * By defining as an arrow function, we guarantee `this` is scoped to the
   * `MediaPage` class if invoked as a callback.
   */
  render = () => {
    // window.location.hash doesn't decode UTF-8. This does, fixing Japanese search
    const input = decodeURIComponent(window.location.hash)
    // Start by just displaying info for one panda by id search
    const results = routes.behavior(input)
    // TODO: count results and display a next page button if necessary
    Env.paging.display_button = true
    // Generate new content frames
    const pandaMedia = results.hits[0] as NodePanda
    const gallery_div = Show.mediaPage.gallery(pandaMedia)
    const new_content = document.createElement('div')
    new_content.className = "profile"
    new_content.id = "contentFrame"
    new_content.appendChild(gallery_div)
    // Swap the new content into the page
    document.getElementById('contentFrame')?.replaceWith(new_content)
    shrinkNames()
    Show.mediaMenus.language()
    Show.mediaMenus.top.render(num(pandaMedia._id))
    footer.redraw("profile")
    color("profile")
    // Add a search bar but hide it until the bottomMenu search button is clicked
    Show.mediaPage.searchBar()
    // Move to the top of the page
    window.scrollTo(0, 0)
  }
}

/**
 * Singleton class representing the Media page, mostly for consistency with the
 * other class-based page objects.
 */
export const media = new MediaPage()

/** 
 * Logic related to the "Options" page. Like all objects representing page
 * state, they are singleton objects for the current browser tab.
 */
interface OptionsPage {
  /** The page body to render or restore for the Options page */
  content: HTMLDivElement
}
class OptionsPage {
  /** Call this in a `hashchange` handler to make the Options page appear */
  hashchange = () => {
    this.render()
    Env.current = this.render
    window.scrollTo(0, 0)   // Go to the top of the page
  }

  /**
   * Render the options page, and replace the exisitng page content. By
   * defining as an arrow function, we guarantee `this` is scoped to the
   * `OptionsPage` class if invoked as a callback.
   */
  render = () => {
    // Disable paging from another page rendering mode
    Env.paging.display_button = false
    this.content = Show.optionsPage.body()
    // Replace existing content frame with the Options page
    document.querySelector('#contentFrame')?.replaceWith(this.content)
    // Add event listeners to the newly created Links page buttons
    footer.redraw("results")
    Show.resultsMenus.language()
    Show.linksMenus.top.render()
    Show.resultsPage.searchBar()   // Ensure the search bar comes back
    color("results")
  }
}

/**
 * Singleton class representing the Options page with settings for changing
 * what content a user sees by default in redpandafinder.
 */
export const options = new OptionsPage()

/** The profiles page display details for an individual panda */
class ProfilePage {
  qr_update = new Event('qr_update')

  /** 
   * By defining as an arrow function, we guarantee `this` is scoped to the
   * `ProfilePage` class if invoked as a callback.
   */
  render = () => {
    // window.location.hash doesn't decode UTF-8. This does, fixing Japanese search
    const input = decodeURIComponent(window.location.hash)
    // Profile pages never have additional content to load
    Env.paging.display_button = false
    // Start by just displaying info for one panda by id search
    const results = routes.behavior(input)
    const pandaProfile = results.hits[0] as NodePanda
    const profile_div = Show.profilePage.panda(pandaProfile)
    const where_divs = Show.profilePage.where(pandaProfile)
    const family_divs = Show.profilePage.family(pandaProfile)
    const children_divs = Show.profilePage.children(pandaProfile)
    const siblings_divs = Show.profilePage.siblings(pandaProfile)
    // Generate new content frames
    const shrinker = document.createElement('div')
    shrinker.className = "shrinker"
    shrinker.appendChild(profile_div)
    for (const content_div of where_divs.concat(family_divs)
                                        .concat(children_divs)
                                        .concat(siblings_divs)) {
      shrinker.appendChild(content_div)
    }
    const new_content = document.createElement('div')
    new_content.className = "profile"
    new_content.id = "contentFrame"
    new_content.appendChild(shrinker)
    // Swap the new content into the page
    document.getElementById('contentFrame')?.replaceWith(new_content)
    Show.profileMenus.language()
    // TODO TOWRITE: need to take id of panda for buttons
    Show.profileMenus.top.render(num(pandaProfile._id))
    footer.redraw("profile")
    color("profile")
    // Add a search bar but hide it until the bottomMenu search button is clicked
    Show.profilePage.searchBar()
    // Update the QR code based on the displayed photo
    window.dispatchEvent(this.qr_update)
    // Move to the top of the page
    window.scrollTo(0, 0)
  }
}

/**
 * Singleton class representing the Profile page, mostly for consistency with
 * the other class-based page objects.
 */
export const profile = new ProfilePage()

/** 
 * Logic related to the results page output. The main render function chooses
 * between other results rendering modes, and we'll likely add many more as
 * time goes on.
 */
class ResultsPage {
  /** Given a search for pandas or zoos, output entity divs */
  entities(results: QueryResult) {
    let content_divs: HTMLDivElement[] = []
    if (results.hits.length == 0) {
      // No results? On desktop, bring up a sad panda
      content_divs.push(Show.emptyResult(Message.Text.no_result))
    }
    results.hits.map(entity => entity as PhotoGraphNode).forEach(entity => {
      // Zoos get the Zoo div and pandas for this zoo
      if (entity.type == "zoo") {
        content_divs.push(Show.resultsPage.zoo(entity))
        content_divs = content_divs.concat(
          Show.resultsPage.zooAnimals(entity))
        content_divs.push(Show.zooDivider("bear-bamboo"))
      } else if (entity.type == "panda")
        content_divs.push(Show.resultsPage.panda(entity))
    })
    // Remove the last element if it's a divider
    if (content_divs.length > 0) {
      const last_element = content_divs[content_divs.length - 1]
      if (last_element.className == 'zooDivider') {
        content_divs.pop()
      }
    }
    return content_divs
  }
  /** 
   * Given a search for N panda ids, return first the list of media photos all
   * of them  are in, or an error message saying they haven't been seen
   * together. Then, display the results for each one. This doesn't work yet
   * for names due to space/tokenizing and name resolution issues for duplicate
   * names... that will be much more work!
   */
  group(results: QueryResult) {
    let content_divs: HTMLDivElement[] = []
    if (results.hits.length == 0) {
      // Push an error message
      content_divs.push(Show.emptyResult(Message.Text.no_group_media_result))
      return content_divs
    }
    // Then, start displaying a list of group photos paged out. Use the query
    // itself to build the list of animals to get results cards for, because
    // the group entity will resolve to a media object.
    // No container div here so just concat.
    const numIdList = results.query.split(" ").map(id => `${num(id)}`)
    if (results.hits.length > 0) {
      content_divs = content_divs.concat(Show.resultsPage.groupGallery(numIdList))
    }
    // Give a list of results for each individual animal
    const animal_results = []
    for (const id of numIdList) {
      const entity = Pandas.graphId<NodePanda>(`panda.${id}`)
      animal_results.push(Show.resultsPage.panda(entity))
    }
    // Let some photos appear first, unless we don't have very many photos
    let insert = 0
    if (content_divs.length > 4)
      insert = 2
    for (const result of animal_results) {
      content_divs.splice(insert, 0, result)
    }
    return content_divs
  }
  /**
   * Given a search for nearest zoos, add zoo divs and the pandas that live there,
   * along with a header message of the zoos by proximity.
   */
  nearby(results: QueryResult) {
    let content_divs: HTMLDivElement[] = []
    if (results.parsed == "geolookup_in_progress") {
      // Stuck at the interstitial after a language transition
      content_divs.push(Message.geolocationStart())
      return content_divs
    }
    // This query only gets zoo results
    results.hits.map(entity => entity as NodeZoo).forEach(entity => {
      // Zoos get the Zoo div and pandas for this zoo
      content_divs.push(Show.resultsPage.zoo(entity))
      const animals = Pandas.sortOldestToYoungest(
        Pandas.searchPandaZooCurrent(entity._id))
      animals.forEach(animal =>
        content_divs.push(Show.resultsPage.panda(animal)))
      content_divs.push(Show.zooDivider("bear-bamboo"))
    })
    // Remove the last element if it's a divider
    const last_element = content_divs[content_divs.length - 1]
    if (last_element.className == 'zooDivider')
      content_divs.pop()
    // HACK: return to entity mode
    Env.output_mode = "entities"
    return content_divs
  }
  /** Photo results have a different structure from panda/zoo results */
  photos(results: QueryResult) {
    let content_divs: HTMLDivElement[] = []
    const max_hits = Env.paging.results_count
    if ((results.parsed == "set_tag") || 
        (results.parsed == "set_tag_subject") ||
        (results.parsed == "set_baby_subject")) {
      // Basic tag views with emoji in the name field
      content_divs = Gallery.tagPhotos(results, max_hits, true)
    } else if (results.parsed.includes("set_tag_intersection")) {
      // Combo tag views, no emoji in the name field
      content_divs = Gallery.tagPhotos(results, max_hits, false)
    } else if ((results.parsed == "set_credit_photos") || 
               (results.parsed == "set_credit_photos_filtered")) {
      content_divs = Gallery.creditPhotos(results, max_hits)
    }
    // HACK: revert to results mode
    Query.clear()
    return content_divs
  }
  /** 
   * By defining as an arrow function, we guarantee `this` is scoped to the
   * `ResultsPage` class if invoked as a callback.
   */
  render = () => {
    // window.location.hash doesn't decode UTF-8. This does, fixing Japanese search
    const input = decodeURIComponent(window.location.hash)
    // Don't assume a paging button is necessary until shown otherwise
    Env.paging.display_button = false
    const results = routes.behavior(input)
    let content_divs = []
    const new_content = document.createElement('div')
    new_content.id = "contentFrame"
    switch(Env.output_mode) {
      case "entities":
        content_divs = this.entities(results)
        break
      case "photos":
        content_divs = this.photos(results)
        new_content.style.textAlign = "center"   // Align photos centered in each row
        break
      case "group":
        content_divs = this.group(results)
        new_content.style.textAlign = "center"   // Align photos centered in each row
        break
      case "nearby":
        content_divs = this.nearby(Geo.state.results)
        break
    }
    const shrinker = document.createElement('div')
    shrinker.className = "shrinker"
    content_divs.forEach(content_div => shrinker.appendChild(content_div))
    new_content.appendChild(shrinker)
    // Redraw the search bar if necessary
    Show.resultsPage.searchBar()
    // Append the new content into the page and then swap it in
    document.getElementById('contentFrame')?.replaceWith(new_content)
    // Call layout adjustment functions to shrink any names that are too long
    shrinkNames()
    Show.resultsMenus.language()
    Show.resultsMenus.top.render()
    footer.redraw("results")
    color("results")
    window.scrollTo(0, 0)   // Move to the top of the page
  }
}

/**
 * Singleton class representing the Results page, mostly for consistency with
 * the other class-based page objects.
 */
export const results = new ResultsPage()

/**
 * Logic related to redpandafidner page routing, implemented as behavior around
 * `#fragment` client-side-routed URLs.
 */
class Routes {
  /** Flexible layout pages */
  dynamic = [
    "#credit",
    "#group",
    "#links",
    "#media",
    "#panda",
    "#profile",
    "#query",
    "#timeline",
    "#zoo"
  ]
  /** Fixed layout pages: about page, empty query page, and options page */
  fixed = ["#about", "#home", "#options"]
  media = ["#media"]
  no_footer = ["#home"]
  profile = ["#profile", "#timeline"]
  results = [
    "#about",
    "#credit",
    "#group",
    "#home",
    "#links",
    "#panda",
    "#query",
    "#zoo"
  ]

  /**
   * Each hashlink determines a different behavior for the page rendering. Do a
   * task based on what the route is. TODO: add tag search URIs
   */
  behavior(input: string) {
    let query_string = undefined
    if ((input.indexOf("#credit/") == 0) && (input.split("/").length == 3)) {
      // link for a page of photo credits for a specific author,
      // including only a specific animal.
      const uri_items = input.slice(8)
      const [ author, filter ] = uri_items.split("/")
      // Don't adjust case for author searches, but eventually we
      // still need to do case-adjustment for the panda name itself
      Env.preserve_case = true
      Env.output_mode = "photos"   // Set output mode for a photo list
      query_string = `credit ${author} ${filter}`
    } else if ((input.indexOf("#credit/") == 0) && (input.split("/").length == 2)) {
      // link for a page of photo credits for a specific author
      const photo_author = input.slice(8);
      Env.preserve_case = true     // Don't adjust case for author searches
      Env.output_mode = "photos"   // Set output mode for a photo list
      query_string = `credit ${photo_author}`
    } else if ((input.indexOf("#panda/") == 0) && (input.split("/").length == 4)) {
      // link for a panda result with a chosen photo.
      const uri_items = input.slice(7)
      const [ panda, _, photo_id ] = uri_items.split("/")
      Env.output_mode = "entities"
      Env.specific_photo = photo_id
      query_string = `panda.${panda}`
    } else if ((input.indexOf("#panda/") == 0) && (input.split("/").length == 2)) {
      // link for a single panda result.
      const panda = input.slice(7)
      Env.output_mode = "entities"
      query_string = `panda.${panda}`
    } else if ((input.indexOf("#group") == 0) &&
               (input.split("/").length >= 2) &&
               (input.split("/").length <= P.db._photo.group_max + 1)) {
      // group display modes (just searching multiple ids for now)
      const id_list = input.slice(7).split("/").map(id => `panda.${id}`)
      Env.output_mode = "group"
      query_string = id_list.join(" ")
    } else if ((input.indexOf("#profile/") == 0) && (input.split("/").length == 4)) {
      // link for a panda profile result with a chosen photo.
      const uri_items = input.slice(9)
      const [ panda, _, photo_id ] = uri_items.split("/")
      Env.specific_photo = photo_id
      query_string = `panda.${panda}`
    } else if ((input.indexOf("#profile/") == 0) && (input.split("/").length == 2)) {
      // link for a single panda profile result.
      const panda = input.slice(9)
      query_string = `panda.${panda}`
    } else if ((input.indexOf("#media/") == 0) && (input.split("/").length == 2)) {
      const panda = input.slice(7)
      query_string = `panda.${panda}`
    } else if (input.indexOf("#query/") == 0) {
      // process a query.
      query_string = input.slice(7)
      // Reset defaults to entity
      Env.output_mode = "entities"
    } else if ((input.indexOf("#zoo/") == 0) && (input.split("/").length == 4)) {
      // link for a panda result with a chosen photo.
      const uri_items = input.slice(5)
      const [ zoo, _, zoo_id ] = uri_items.split("/")
      Env.output_mode = "entities"
      Env.specific_photo = zoo_id
      query_string = `zoo.${zoo}`
    } else if ((input.indexOf("#zoo/") == 0) && (input.split("/").length == 2)) {
      // link for a single zoo result.
      const zoo = input.slice(5)
      Env.output_mode = "entities"
      query_string = `zoo.${zoo}`
    } else {
      // Don't know how to process the hashlink, so do nothing
      throw new Error("TODO: unrecognized route")
    }
    // Run the query through the parser and return results
    return Query.result(query_string)
  }

  /**
   * On initial page load, look for specific hashes that represent special
   * buttons and queue up that page for loading if necessary.
   */
  check() {
    // TODO ES6: refer to methods on singleton classes
    const mode = window.location.hash.split('/')[0]
    if (this.profile.includes(mode))
      Env.current = profile.render
    else if (this.media.includes(mode))
      Env.current = media.render
    else if (window.location.hash == "#about")
      Env.current = about.render
    else if (window.location.hash == "#links")
      Env.current = links.render
    else if (window.location.hash == "#options")
      Env.current = options.render
    else if (this.dynamic.includes(mode))
      Env.current = results.render
    else
      Env.current = home.render
  }

  /**
   * Determine if the current page route includes one of the routes
   * specified in the different routes lists above.
   */
  memberOf(routeList: string[], current_route: string) {
    for (let route of routeList) {
      if (current_route.includes(route)) {
        return true
      }
    }
    return false
  }
}

/** Singleton class representing the redpandafinder routing behavior */
export const routes = new Routes()
