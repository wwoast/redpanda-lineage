# Red Panda Lineage
----

# Design Rationales

## Data Formats

### Everything Is Text

The Red Panda Lineage dataset is managed as a series of folders and text files. Inside the `data/pandas/` folder, each `.txt` file represents one panda. Inside the `data/zoos/` folder, each `.txt` file represents one zoo. The [schema docs](https://github.com/wwoast/redpanda-lineage/blob/master/docs/SCHEMAS.md) outline what our format is. 

The intent is for anyone with a text editor to easily be able to contribute to the dataset. Unfortunately, it is burdensome to contribute for people that don't understand software development workflows with GitHub, partly because `git` itself has a high barrier to understanding, and partly because this dataset quickly grew to hundreds of text files, which requires a development-grade text editing strategy to effectively manage. 

### Simple Text Format + Schema Expansion

All text files follow a loose standard typically used by `.ini` files. This `.ini` standard is limited to `key: value` pairs, without hierarchies or complex data types for values. This is intended to keep the schemas as simple to write and understand as possible, while still supporting enough flexibility for new keys (field types) to be added as the lineage dataset evolves. 

### Community

Hopefully the data curated by this project will be usable by a community of red panda supporters and appreciators. To better foster community outreach and engagement, rather than embed media into this dataset, we want to link to content online, and encourage the regular updating and inclusion of links to new media content on YouTube, Instagram, Twitter, and elsewhere. We will seek permission for any content we link within the Red Panda Lineage dataset.

----

## Hosting and Deployment

### Background: Why GitHub

GitHub and similar "code forge" tools exist near the frontier of collaborative workflows. Most GitHub public projects allow anyone with software expertise to contribute fixes and updates back to open-source projects. _redpanda-lineage_ resembles many other software engineering projects with a public _Code Review_ and coordination process.

The one thing that remains unusual about _redpanda-lineage_ is using these software engineering tools and principles for _data collection and aggregation_ about red pandas, not just code.

### Machine Review

The `export/redpanda.json` file is built with the `data/build.ts` script, and checks the input files for any misformatting or deficiencies. Previously this ran in GitHub _Continuous Integration_ but this feature began costing money so now it exists as manual pre-commit checks.

### A JSON Dataset, Built for Web Applications, and Always Up-To-Date

Since the entire dataset is designed to be downloaded as part of a search website, any user searches will query the locally-downloaded JSON data and finish almost instantly. On modern computers, datasets with many thousands of items can be easily stored in RAM, so you don't need to wait for a remote database to answer your questions. Just download the whole thing! We don't expect a red panda dataset to grow larger than what a modest computer or smartphone can keep in memory.

Taking advantage of a static JSON dataset, and the Dagoba client-side graph database library, all search page behavior can occur in the browser, which means that static hosting is an option. GitHub itself offers static web hosting through its GitHub Pages feature. _redpanda-lineage_ leverages GitHub pages, not only for documentation and web content, but to store the latest-available copy of the `redpanda.json` dataset.

----

# Implementation Strategy

## Red Panda Search Forms

A fully usable, GitHub-hosted search page for the Red Panda data is being developed as part of this repository, with `index.html` and the `ui/js/` folder having most of the contents. The JS files are built from TypeScript files in the `ui/ts/` folder using a `Makefile` which iterates on the `deno transpile` command.

### ES6 Import Strategy and Import Maps

Since code transpiling doesn't reliabily update JS module import filenames between TypeScript and JavaScript, there are a set of bare-literal import names used to represent each TS file. These bare literals are defined in two separate import maps: one for the [Deno](https://deno.land) command-line, and one for web browsers.

When using Deno to run scripts or transpile TS to JS, Deno uses an import map defined inside the `ui/deno.json` import map.

When the website loads in the browser, a browser-specific import map leverages the same bare-literal import names, but points them at the transpiled JS output. This import map is inlined into `index.html`.

----

## Search Query Processing

Having a site focused on Red Panda searching makes it straightforward to process unstructured text to terms automatically keyed on types like "panda" or "zoo".

The process will have many steps:

  1. Parsing the Input String into Keywords and Subjects
  2. Classifying Input Tokens into Search Result Sets
  3. Resolving Search Subjects
  4. Resolving Search Result Types
  5. Merging Result Sets into a Final Set

The current parsing strategy involves a left-to-right parser called _jsleri_. 

### Keywords

Search keywords define the different varieties of searches that can be performed. There are basic keywords like _panda_ or _zoo_, but family relationships and other intuitive phrases
should be keywords as well.

Each keyword rule defines a set of keywords in all possible search input languages. In practice it's important to accept arbitrary language text as input, potentially even emojis, to support the fastest possible search input entry.

  * Type Operators:
    * English: `panda`, `zoo`
  * Sub-Type Operators:
    * Unary:
      * English: `alive`, `dead`, `born (before, after, on, around, at)`, `died (before, after, on, around, at)`
    * Binary:
      * `born (between)`, `died (between)`
  * Boolean Operators:
    * Unary:
      * English: `not`
    * Binary:
      * English: `and`, `or`, `nor`
  * Family Operators:
    * Unary:
      * English: `aunt`, `brother`, `cousin`, `children`, `dad`, `grandma`, `grandpa`, `litter`, `mate`, `mom`, `nephew`, `niece`, `parents`, `relatives`, `siblings`, `uncle`
    * Binary:
      * English: `children`, `relatives`, `siblings`
    * N-Ary:
      * `relatives`, `siblings`
  

### Resolving Search Subjects

The search query itself may lend a single possible interpretation to what a search subject may be. For instance, _grandpa <subject>_ clearly requires the subject to refer to a panda, not a zoo. However, _born before <subject>_ may have valid search strategies in the case that the subject is a date, or an animal's name.

### Search Result Sorting and Related Results

In Dagoba's naive tree search, when you search for siblings of a panda, you'll get the animal's brothers and sisters twice in the dataset: once from following the mother's links, and once from following the father's links. Knowing this, you wouldn't expect Dagoba to have any notion of domain-relevant sorting of graph search results would be either.

What is the desired order of search results? And what related information might a user want to see when searching for a panda? Let's talk about this based on what a user might expect, oriented around different search workflows.

### Single Panda Result

If you search for a single panda, either by `panda.ID`, or by specifying both a name and a zoo, you expect to have one clear match for your animal. However, a single result for the search page isn't terribly useful, especially since this is a site about families of red pandas. So if the search you perform returns just a single panda, it makes sense to also return, in order:

* Any litter mates the panda has, regardless of which zoo they're at
* The panda's mother and father
* Any siblings the panda has that you might see at the same zoo, up to a limit of three
  * Any more than three could get a summary card of siblings, rather than result cards
* Any children for this panda you'd see at the same zoo
  * Any more than three could get a summary card of siblings, rather than result cards
* A zoo card with information about the zoo (last)

This way, you get an appreciation for the family traits and similarities, as well as context on which pandas at a zoo are related to each other.

Color text for these search results should indicate any pandas' relationships to the one you searched for (mothers, fathers, brothers, sisters, children).

Eventually single-panda results will also display timeline-related data for a panda, such as when major family events happened or when they moved zoos, as well as additional information like nicknames, exact species, and maybe preferred foods. 

### Multiple Pandas with the Same Name

If you search for a panda by name, and there are multiple pandas with that name, the search results should only provide the list of pandas whose names match what you searched for. Ideally, the sorting order would be based on what zoos are most popular, but this isn't something we can reasonably track in the lineage database. It's most likely that pandas you want are on display, which means we should sort based first on youthfulness, and then display any pandas who have passed away afterwards, also in order of age.

### Search for a Zoo

If you search for a zoo, you likely want to see all the pandas a zoo currently has. In this case, we'll display a single result card for every panda in the dataset, organized by birthday from oldest to youngest, and leaving out any pandas that have passed away at this zoo.

If you want specific information about pandas at particular zoos, can do "born at" or "lived at" queries for a particular `zoo.ID`.

### Other Searches

There are stubs for boolean logic in searches, as well as searching for children, littermates, and other family relations, on the lineage graph. None of these are implemented yet.

----

## Single Page Application Routing

Since all resources for this website are loaded in the browser after the first page visit, there's no strong concept of loading resources over the network. However, we still want clicking through the web interface to activate things related to the browser's history, forward, and back buttons. Additionally, we want URLs that are visited to clearly represent what pandas or conditions we searched for. These types of issues in a single-page web application are often handled by a routing library.

However, by utilizing ''hash links'', such as the common `<a href="#next-section">` style links the web has supported since the beginning, you can write a really solid single-page-application routing strategy without any fancy application routing libraries. After all, ''hash links'' don't require network calls, and neither does the red panda lineage page once you've loaded it for the first time! 

Hash links don't look quite as pretty as visiting a domain and subfolders, but they also don't deceive users about what's a network resource versus a local one. Most importantly, you can still bookmark hash links and copy/paste them into messages to your friends.

### Routing Hierarchy

 * `#panda` links will scope to individual animal references
 * `#zoo` links will scope to individual zoo references
 * `#query` links will scope to results in the style of search query processing, which may include many results
 * `#timeline` links will scope to full biography and timeline info for an individual animal

### Routing Strategies For Known Entities (Pandas, Zoos)

Since all links in the a page of panda results will be ''hash links'', we need to differentiate between two different flavors of links for different use cases:

 * Traditional ''hash links'' which scroll forward to find an `#identifier` in the page.
   * I'm calling these ''in links'' since they don't cause the entire page to redraw
   * Their format will use underscores: `<a href="#panda_4">` will find Lychee in the search results
 * Links which load information for a specific panda, and wipe any existing search results.
   * I'm calling these ''go links'' since they'll appear to work very similarly to traditional off-page links
   * Their format will use slashes, like a folder: `<a href="#panda/4">` will load Lychee's detailed information

All of these links need to specify exact matches for zoos or pandas to function properly, so the routes will only support ID numbers for entities.

Go links should also encode the current displayed panda photo in the search results, so that when loading the detailed panda information (which includes a photo carousel), the larger photo loaded will match the smaller one displayed previously. So in practice, many Panda ''go links'' will look like `<a href="#timeline/4/photo/1">`. 

### Routing Strategy for Queries

A query URI should specify the exact search performed, so that it can be directly linked. If the query can be expressed as a  UTF-8 string, the fact that it's a ''hash link'' should mean the web server won't try to do any unexpected processing or routing on its own. Example: `<a href="#query/panda: lychee OR panda: hao">`

Queries may be complex and arbitrary enough that we need to start worrying about misuse or malformed input, for something like a cross-site scripting (XSS) attempt. So an upper-limit on query length should be enforced, something like 50 characters or so. This will also prevent the graph database from trying to load results for a large number of animals, which due to graph traversing, can be multiple times larger than the initial dataset!