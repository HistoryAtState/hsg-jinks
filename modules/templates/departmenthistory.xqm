xquery version "3.1";

module namespace dh="https://history.state.gov/ns/templates/departmenthistory";

import module namespace page="http://teipublisher.com/ns/templates/page" at "page.xqm";
import module namespace pages="http://www.tei-c.org/tei-simple/pages" at "../lib/pages.xql";
import module namespace nav="http://www.tei-c.org/tei-simple/navigation" at "../navigation.xql";
import module namespace hsg="https://history.state.gov/ns/templates/hsg" at "hsg.xqm";
import module namespace alpha="https://history.state.gov/ns/templates/alpha" at "alpha.xqm";

declare namespace tei="http://www.tei-c.org/ns/1.0";

(:~
 : Short History and Buildings (#1134/#1135) are single-file TEI monographs --
 : unlike FRUS volumes, which xinclude-split each division into its own
 : physical file -- so, unlike hsgapi:view-interior, a division cannot be
 : addressed by resolving to its own document via document-uri(root(...)).
 : Every chapter/subchapter lives in the one file; dhapi:monograph-section
 : locates the division by @xml:id and hands the div node itself straight to
 : page:transform, bypassing vapi:view's whole-document resolution.
 :)
declare variable $dh:OP_COL := "/db/apps/other-publications";

declare function dh:monograph-doc($publication as xs:string) as document-node() {
    doc($dh:OP_COL || "/" || $publication || "/" || $publication || ".xml")
};

declare function dh:monograph-title($doc as document-node()) as xs:string {
    normalize-space(($doc//tei:titleStmt/tei:title[@type='complete'])[1])
};

declare function dh:monograph-short-title($doc as document-node()) as xs:string {
    normalize-space(($doc//tei:titleStmt/tei:title[@type='short'])[1])
};

(:~
 : The YouTube player for a diplomatic-courier film (#1146), the same markup
 : as a FRUS video (the media elementSpec in resources/odd/hsg-jinks.odd): a
 : 16:9 youtube-nocookie player, with a "Watch ... on YouTube" link below it
 : for readers whose network blocks YouTube. The films moved from Brightcove
 : to the Department's YouTube channel.
 :)
declare function dh:courier-video($youtubeId as xs:string, $title as xs:string) as element(div) {
    <div class="hsg-video">
        <div class="hsg-video__frame">
            <iframe src="https://www.youtube-nocookie.com/embed/{$youtubeId}" title="{$title}" loading="lazy"
                allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                referrerpolicy="strict-origin-when-cross-origin" allowfullscreen="allowfullscreen"></iframe>
        </div>
        <p class="hsg-video__link"><a href="https://www.youtube.com/watch?v={$youtubeId}">Watch “{$title}” on YouTube</a></p>
    </div>
};

(:~
 : Resolve a division by @xml:id -- the one lookup dhapi:monograph-section's
 : 404 guard and dh:current-section's template-side re-resolution must agree
 : on exactly. Returns however many elements actually match (0, 1, or more,
 : the last from a malformed document with a duplicate id); callers check
 : count() themselves rather than this function silencing a duplicate down to
 : one candidate.
 :)
declare function dh:monograph-division($doc as document-node(), $sectionId as xs:string) as element(tei:div)* {
    $doc//tei:div[@xml:id = $sectionId]
};

(:~
 : Every division carrying an @xml:id, in document order -- the addressable
 : divisions. Not restricted by @type: short-history nests two levels deep
 : (chapter > subchapter) while buildings is one flat level (section), so the
 : traversal follows actual DOM nesting rather than assumed type values.
 :
 : Walks front/body/back, not body alone: buildings has front matter
 : (intro, foreword -- both carry a real @xml:id, contrary to this
 : function's first version, which assumed the old app's hardcoded "intro"
 : section-id meant the division had none) and back matter (a numbered
 : section continuing body's own sequence). Found live, the hard way: a
 : Cypress acceptance spec (#1149) clicking through the TOC never reached
 : "intro" because the traversal stopped at body, even though
 : /buildings/intro itself resolved fine (dh:monograph-division searches the
 : whole document, not body-scoped) -- the section existed and rendered, but
 : nothing linked to it. short-history has no front/back (confirmed:
 : grepping its source for those elements finds none), so this is a no-op
 : widening for that document.
 :
 : An un-id'd division (short-history's lead-in subchapters) is skipped
 : rather than special-cased: it has no id to link to, and its content still
 : reaches the reader because it is nested inside its addressable ancestor's
 : div, which page:transform renders in full.
 :)
declare function dh:monograph-divisions($doc as document-node()) as element(tei:div)* {
    $doc//(tei:front | tei:body | tei:back)//tei:div[@xml:id]
};

(:~
 : Table of contents: top-level divisions as items. A publication's
 : Contents lists its chapters only, never their articles, on every page
 : of the publication (OP#1606): a chapter's page lists its articles in
 : its body instead (dh:monograph-chapter-contents). On an article's page
 : its chapter is marked. The left sidebar's Contents on the landing page
 : and the section pages (#1135, marks $current). Walks front/body/back's
 : own top-level divisions, same reasoning as dh:monograph-divisions above.
 :)
declare function dh:monograph-toc($context as map(*), $doc as document-node(), $route as xs:string, $current as xs:string?) as element(ul) {
    <ul class="usa-sidenav">
    {
        for $division in $doc/tei:TEI/tei:text/(tei:front | tei:body | tei:back)/tei:div[@xml:id]
        let $id := $division/@xml:id/string()
        return
            <li class="usa-sidenav__item">
                <a href="{$context?context-path}/departmenthistory/{$route}/{$id}">
                {
                    if ($id = $current) then (attribute class {"usa-current"}, attribute aria-current {"page"})
                    else if (exists($current) and exists($division//tei:div[@xml:id = $current])) then
                        (attribute class {"usa-current"}, attribute aria-current {"true"})
                    else (),
                    normalize-space($division/tei:head[1])
                }
                </a>
            </li>
    }
    </ul>
};

(:~
 : Previous/next division among dh:monograph-divisions, in document order --
 : flattens chapters and their nested subchapters into one reading sequence.
 :)
declare function dh:monograph-prev-next($doc as document-node(), $current as xs:string) as map(*) {
    let $divisions := dh:monograph-divisions($doc)
    let $pos := index-of($divisions/@xml:id/string(), $current)[1]
    return map {
        "prev": if ($pos > 1) then $divisions[$pos - 1] else (),
        "next": if ($pos < count($divisions)) then $divisions[$pos + 1] else ()
    }
};

(:~
 : Section-page trail: Department History > <monograph short title> >
 : [chapter title, if $division is one of its subchapters] > current
 : division title.
 :)
(:~
 : The section a monograph's breadcrumb starts from: More Resources for
 : the Short History, which the menu and sidebar file there (OP#1605),
 : though its address stays under /departmenthistory (OP#1635);
 : Department History for the others (Buildings).
 :)
declare %private function dh:monograph-section($route as xs:string) as xs:string {
    if ($route = 'short-history') then 'more-resources' else 'departmenthistory'
};

declare function dh:monograph-trail($doc as document-node(), $route as xs:string, $division as element(tei:div)) as map(*)+ {
    let $parent-division := $division/parent::tei:div[@xml:id]
    let $trail := (
        map { "label": dh:monograph-short-title($doc), "href": "/departmenthistory/" || $route },
        if (exists($parent-division)) then
            map { "label": normalize-space($parent-division/tei:head[1]), "href": "/departmenthistory/" || $route || "/" || $parent-division/@xml:id }
        else (),
        map { "label": normalize-space($division/tei:head[1]) }
    )
    return hsg:section-trail(dh:monograph-section($route), $trail)
};

declare function dh:monograph-toc-trail($context as map(*), $publication as xs:string) as map(*)+ {
    let $doc := dh:monograph-doc($publication)
    return hsg:section-trail(dh:monograph-section($publication), (map { "label": dh:monograph-short-title($doc), "href": "/departmenthistory/" || $publication }))
};

(:~
 : Resolves the requesting publication/section from the request parameters
 : dhapi:monograph-section threaded through vapi:html. Each of the section
 : page's four independent [[ ]] interpolation sites (breadcrumb, sidebar,
 : content, pagination) calls this and re-resolves rather than sharing state
 : -- there is no way to share a `let` binding across separate template
 : blocks, and doc()/id() lookups are cheap against an in-memory eXist
 : collection.
 :)
(:~
 : The page title for a monograph section, reference parity with hsg-shell's
 : static-titles (OP#1333): short-history sections carry their own head plus
 : the "Short History" trail; buildings sections all share the monograph
 : title (upstream renders "<pages:navigation-title> - Buildings - ..." and
 : that template resolves to the monograph title, not the section head).
 :)
declare function dh:monograph-section-title($context as map(*)) as xs:string {
    if ($context?request?parameters?publication = 'buildings') then
        "Buildings of the Department of State - Buildings - Department History - Office of the Historian"
    else
        normalize-space(dh:current-section($context)?division/tei:head[1])
        || " - Short History - Department History - Office of the Historian"
};

declare %private function dh:current-section($context as map(*)) as map(*) {
    let $publication := $context?request?parameters?publication
    let $sectionId := $context?request?parameters?sectionId
    let $doc := dh:monograph-doc($publication)
    let $division := dh:monograph-division($doc, $sectionId)
    return map { "publication": $publication, "doc": $doc, "division": $division }
};

declare function dh:monograph-section-trail($context as map(*)) as map(*)+ {
    let $s := dh:current-section($context)
    return dh:monograph-trail($s?doc, $s?publication, $s?division)
};

declare function dh:monograph-section-sidebar($context as map(*)) as element(nav) {
    let $s := dh:current-section($context)
    return dh:monograph-contents($context, $s?doc, $s?publication, $s?division/@xml:id/string())
};

(:~
 : A publication's Contents panel for the left sidebar, $current marked:
 : on its section pages and, with nothing marked, on its landing page
 : (OP#1604).
 :)
declare function dh:monograph-contents($context as map(*), $doc as document-node(), $publication as xs:string, $current as xs:string?) as element(nav) {
    <nav aria-label="Side navigation" class="toc">
        <h2><pb-i18n key="document.contents">Contents</pb-i18n></h2>
        {dh:monograph-toc($context, $doc, $publication, $current)}
    </nav>
};

(:~
 : The Open button of a publication's landing page (OP#1604): the first
 : section, as on a FRUS volume landing.
 :)
declare function dh:monograph-open-link($context as map(*), $publication as xs:string) as element(a) {
    let $first := dh:monograph-divisions(dh:monograph-doc($publication))[1]/@xml:id/string()
    return
        <a class="usa-button hsg-frus__open" href="{$context?context-path}/departmenthistory/{$publication}/{$first}">Open</a>
};

(:~
 : The Buildings landing page (OP#1604), drawn as a FRUS volume landing:
 : the title, the cover (the figure that opens the Introduction, served
 : from static.history.state.gov/buildings as in hsg-shell), the publisher
 : and year from the publicationStmt ("Department of State, 1985"), and an
 : Open button to the first section.
 :)
declare function dh:buildings-landing($context as map(*)) as element(article) {
    let $doc := dh:monograph-doc("buildings")
    let $cover := ($doc//tei:graphic/@url)[1]/string()
    let $publication := normalize-space(($doc//tei:publicationStmt/tei:p)[1])
    let $publisher := replace($publication, ",\s*\d{4}$", "")
    let $year := replace($publication, "^.*(\d{4})$", "$1")[matches($publication, "\d{4}$")]
    return
        <article class="hsg-frus__landing">
            <header class="hsg-frus__landing-header">
                <h1>{dh:monograph-title($doc)}</h1>
            </header>
            <div class="hsg-frus__landing-intro">
                {
                    if ($cover) then
                        <div class="hsg-frus__cover-frame">
                            <img class="hsg-frus__cover" src="https://static.history.state.gov/buildings/{$cover}"
                                alt="Book Cover of {dh:monograph-title($doc)}"/>
                        </div>
                    else ()
                }
                <div class="hsg-frus__landing-summary">
                    <dl class="hsg-frus__meta">
                        <dt>Publisher:</dt>
                        <dd class="hsg-frus__publisher">{$publisher}</dd>
                        {
                            if ($year) then (
                                <dt>Publication year:</dt>,
                                <dd class="hsg-frus__pubdate">{$year}</dd>
                            ) else ()
                        }
                    </dl>
                    {dh:monograph-open-link($context, "buildings")}
                </div>
            </div>
        </article>
};

(:~
 : Body of the requested division, rendered through the base ODD's
 : unmatched-mode fallback (div elementSpec's predicate-less
 : behaviour="block") rather than a dedicated ODD mode: passing a plain-TEI
 : div node with no frus-* markers needs no more than that default wrapping,
 : and head/p/graphic/hi already fall through to teipublisher.odd (or this
 : app's own hsg-jinks.odd overrides) with $division passed through
 : unmodified.
 :
 : $division is passed to page:transform as-is, still attached to its
 : source document -- an earlier version reconstructed a detached copy
 : (stripping the division's own <head> via a computed element
 : constructor) to solve the heading-level problem below, which silently
 : broke page:transform for the *entire* subtree: teipublisher's rendering
 : depends on base-uri()/document context that a freestanding in-memory
 : fragment doesn't have, so every section page rendered an empty content
 : div (found via a PR review comparing against the reference site, not by
 : any test -- the existing Cypress spec only asserted the <h1> was
 : present, which the old version still produced).
 :
 : Explicit <h1> from the division's own <head> text, WITHOUT stripping
 : that <head> from what's handed to page:transform -- the ODD still
 : renders it too, as part of the division's normal content (confirmed:
 : customizing the "head" elementSpec itself, scoped to the division's own
 : top-level head via a "sectionId" parameter, compiles and evaluates
 : correctly in isolation but never actually fires live -- teipublisher's
 : "section"/"block" behaviour implementations for div appear to extract
 : and render a div's own immediate head directly, without re-dispatching
 : it back through the elementSpec model-matching machinery, so an
 : elementSpec-level override can't reach it). The ODD's own rendering of
 : that same head is hidden via CSS instead (resources/css/hsg-theme.css,
 : ".tei-div > :first-child.tei-head"), scoped to only the division's own
 : *first* child -- nested subchapter heads (seen when a chapter's page
 : renders its subchapters' content inline) are never a div's first child
 : at the top level and remain visible, at whatever level the ODD assigns
 : them, which is correct there.
 :
 : Buildings' 357 footnotes (place="foot", forced in hsg-jinks.odd's own
 : "note" elementSpec override since the source carries no @place at all)
 : render inline via tei-publisher-lib's own "note" behaviour: a small
 : in-text marker, a <dl class="footnote"> with the full text right where
 : the note occurred, and a <pb-popover> with its own independent copy for
 : hover/click. A first attempt just hid the <dl> with CSS (display: none)
 : -- functional (the popover still works), but not what the reference
 : site does, which collects every note into a single <div class="footnotes">
 : after the main content, with a border-top divider (#1096, PR follow-up
 : screenshot comparison). pages:process-content (modules/lib/pages.xql,
 : used elsewhere in this app by page:content for the pb-view SSR path)
 : already implements exactly that consolidation step -- reused its own
 : two building blocks (pages:clean-footnotes to strip class="footnote"
 : elements out of the transformed body, nav:output-footnotes to re-emit
 : them collected, separating any pb-popover elements into their own
 : sibling <div class="popovers"> so hover/click still works alongside the
 : now-visible bottom list) rather than reimplementing the same walk.
 :)
declare function dh:monograph-section-content($context as map(*)) as element()+ {
    let $s := dh:current-section($context)
    let $division := $s?division
    (: A chapter's page shows the chapter's own introduction only, not its
       articles, which have pages of their own and are listed beneath it
       (OP#1606, dh:monograph-chapter-contents). The introduction is
       the chapter's un-id'd lead-in division, whose head repeats the
       chapter's title and is dropped below like the division's own. Its
       nodes stay attached to the document: see above. :)
    let $nodes :=
        if (exists($division/tei:div[@xml:id])) then
            $division/* except ($division/tei:head[1], $division/tei:div[@xml:id])
        else
            $division
    let $transformed := page:transform($nodes, map { "mode": "monograph-section" })
    (: The division's own head renders as the page h1 below, so drop the
       transform's copy of it (the outermost section's leading heading) or
       the page shows its title twice (OP#1336). Done here rather than with
       an empty head model in the ODD: an empty-output model on head in this
       position crashes eXist 7's serializer with an
       ArrayIndexOutOfBoundsException. :)
    let $transformed :=
        if ($transformed instance of element() and contains($transformed/@class, 'tei-div')) then
            element { node-name($transformed) } {
                $transformed/@*,
                $transformed/node() except $transformed/*[contains(@class, 'tei-head')][1]
            }
        else
            $transformed
    let $body := pages:clean-footnotes($transformed)
    let $footnotes :=
        for $fn in $transformed//*[@class = "footnote"]
        return element { node-name($fn) } { $fn/@*, pages:clean-footnotes($fn/node()) }
    return (
        <h1>{normalize-space($division/tei:head[1])}</h1>,
        $body,
        if ($footnotes) then nav:output-footnotes($footnotes) else ()
    )
};

(:~
 : A chapter's contents (OP#1606), beneath its introduction on the
 : chapter's page, as hsg-shell's chapter page lists them: each article,
 : linked. Empty for a division without articles.
 :)
declare function dh:monograph-chapter-contents($context as map(*)) as element(nav)? {
    let $s := dh:current-section($context)
    let $articles := $s?division/tei:div[@xml:id]
    where exists($articles)
    return
        <nav class="hsg-monograph__chapter-contents" aria-labelledby="chapter-contents-heading">
            <h2 id="chapter-contents-heading">Contents</h2>
            <ul>
            {
                for $article in $articles
                return
                    <li><a href="{$context?context-path}/departmenthistory/{$s?publication}/{$article/@xml:id}">{normalize-space($article/tei:head[1])}</a></li>
            }
            </ul>
        </nav>
};

declare function dh:monograph-section-pagination($context as map(*)) as element(nav)? {
    let $s := dh:current-section($context)
    let $nav := dh:monograph-prev-next($s?doc, $s?division/@xml:id/string())
    return
        if (empty($nav?prev) and empty($nav?next)) then ()
        else
            <nav aria-label="Pagination" class="usa-pagination">
                <ul class="usa-pagination__list">
                {
                    if (exists($nav?prev)) then
                        <li class="usa-pagination__item usa-pagination__arrow">
                            <a href="{$context?context-path}/departmenthistory/{$s?publication}/{$nav?prev/@xml:id}" class="usa-pagination__link usa-pagination__previous-page">
                                <pb-i18n key="odd.previous">Previous</pb-i18n>
                            </a>
                        </li>
                    else (),
                    if (exists($nav?next)) then
                        <li class="usa-pagination__item usa-pagination__arrow">
                            <a href="{$context?context-path}/departmenthistory/{$s?publication}/{$nav?next/@xml:id}" class="usa-pagination__link usa-pagination__next-page">
                                <pb-i18n key="odd.next">Next</pb-i18n>
                            </a>
                        </li>
                    else ()
                }
                </ul>
            </nav>
};

(:~
 : POCOM (Principal Officers & Chiefs of Mission) is the epic's "no-ODD"
 : record-rendering concern (#1147's data-transformation decision): plain,
 : unnamespaced custom XML -- not TEI -- with thousands of small records
 : joined by id, not a document tree the ODD can transform. Every POCOM page
 : is server-side XQuery computing HTML directly, the same way
 : hsg:volume-list computes historicaldocuments' section-landing list, just
 : with joins instead of a single traversal.
 :
 : #1136 (Secretaries) is this concern's pilot, per the ticket's own text --
 : the simplest record-backed page, one file
 : (positions-principals/secretary.xml), no cross-collection joins yet
 : (principal officers/chiefs of mission add code-table and
 : concurrent-appointments joins; by-name/by-year add range queries across
 : the whole 4,261-person collection).
 :)
declare variable $dh:POCOM_COL := "/db/apps/pocom";

(:~
 : A person record by id. Unindexed collection scan across 4,261 files --
 : same technique hsg-shell's pocom-html.xqm used (collection(...)/person[id
 : = $id]) -- acceptable for a pilot; worth an index if per-page latency
 : becomes a problem once by-name/by-year (#1137/#1138) are querying this
 : collection on every request instead of a handful of times per secretaries
 : list.
 :)
declare function dh:person-doc($personId as xs:string) as element(person)? {
    collection($dh:POCOM_COL || "/people")/person[id = $personId]
};

(:~
 : Display name, forename before surname -- same order as hsg-shell's
 : pocom:person-name-by-id. genName (e.g. "Jr.") appended when present.
 : Empty for no person, as hsg-shell's string-join gave: returning () here
 : broke the declared xs:string and answered the whole page with 500.
 :)
declare function dh:person-name($person as element(person)?) as xs:string {
    if (empty($person)) then
        ""
    else
        string-join(
            ($person/persName/forename, $person/persName/surname, $person/persName/genName)
                ! normalize-space(.)[. != ''],
            ' '
        )
};

(:~
 : Walks forward through immediately-following @treatAsConsecutive siblings
 : to find the principal whose <ended> date is the term-chain's real end.
 : Confirmed against the live data: of secretary.xml's 72 <principal>
 : entries, exactly one (James Monroe's second term, 1815) carries
 : @treatAsConsecutive="yes" -- the two entries have a real gap between them
 : (1814-09-30 to 1815-02-28) but are displayed as one continuous term.
 : Generic across every positions-principals record (#1139 reuses this for
 : every role, not just Secretary), not just secretary.xml.
 :)
declare %private function dh:principal-chain-end($principal as element(principal), $following as element(principal)*) as element(principal) {
    if (exists($following) and $following[1]/@treatAsConsecutive = 'yes') then
        dh:principal-chain-end($following[1], subsequence($following, 2))
    else
        $principal
};

(:~
 : Chronological officeholder list for one principal-position record, each
 : entry's year range computed via dh:principal-chain-end -- consecutive
 : terms merge into one entry, non-consecutive re-appointments (several
 : Secretaries served non-adjacent terms without the flag) each get their
 : own. No end date (still serving) renders as "-present". Shared by #1136
 : (secretary.xml specifically) and #1139 (every principal-position role).
 :)
declare function dh:principal-position-officeholders($context as map(*), $position as element(principal-position)) as element(ol) {
    let $principals := $position/principals/principal
    (: One range-index lookup for all officeholders, keyed by id. Filtering all
       4000+ people once per officeholder took ~3 s for secretary.xml. A
       principal can still name a person by a superseded old-id (Huntington
       Wilson in third-assistant-secretary.xml): that person is found by it
       too, and linked by the current id rather than through the people
       page's old-id redirect. :)
    let $ids := distinct-values($principals/person-id)
    let $people := map:merge(
        for $person in collection($dh:POCOM_COL || "/people")/person[id = $ids or old-ids/old-id = $ids]
        for $key in ($person/id, $person/old-ids/old-id)[. = $ids]
        return map:entry(string($key), $person)
    )
    return
        <ol class="usa-prose">
        {
            for $p at $pos in $principals
            where not($p/@treatAsConsecutive = 'yes')
            let $following := subsequence($principals, $pos + 1)
            let $chain-end := dh:principal-chain-end($p, $following)
            let $person := $people(string($p/person-id))
            let $person-id := ($person/id, $p/person-id)[1] ! string()
            let $start-year := substring($p/started/date, 1, 4)
            let $end-date := normalize-space($chain-end/ended/date)
            let $end-year := if ($end-date != '') then substring($end-date, 1, 4) else 'present'
            return
                <li>
                    <a href="{$context?context-path}/departmenthistory/people/{$person-id}">{dh:person-name($person)}</a>
                    <span> ({$start-year}&#8211;{$end-year})</span>
                </li>
        }
        </ol>
};

declare function dh:secretaries($context as map(*)) as element(ol) {
    dh:principal-position-officeholders($context, doc($dh:POCOM_COL || "/positions-principals/secretary.xml")/principal-position)
};

(:~
 : #1141, the section's most complex page and its only TEI/record hybrid.
 :
 : Deliberately simplified against hsg-shell's pocom-html.xqm
 : (format-roles/format-role/sort-roles, ~250 lines): every role this person
 : held renders as its own entry, in the form production's by-name and
 : by-year listings use (dh:person-roles), rather than grouping concurrent
 : appointments into one entry with an auto-generated cross-accreditation
 : summary, and role dates are a year range rather than the full
 : Appointed/Entry-on-Duty/Assumed-Charge/Presentation-of-Credentials/
 : Termination label set that varies by role class. Both are real gaps versus
 : the reference site, tracked here rather than silently matched -- fixing
 : them needs concurrent-appointments joins and the role-class date-label
 : rules, deferred rather than guessed at for this first pass.
 :)

(:~
 : #1140's gsh join, closing the placeholder #1141 originally left here: the
 : countries-old collection (confirmed reachable directly, no need to import
 : the foreign gsh.xqm module for a plain id-to-label lookup) resolves a
 : territory id to its display name. Falls back to a bare title-case of the
 : id itself (still used directly by nothing now, but kept as insurance
 : against a territory id with no countries-old entry -- verified there
 : isn't one today: missions-countries' 199 territory-ids and
 : countries-old's 199 non-suppressed ids are exactly the same set, see
 : dh:chiefs-by-country-list).
 :)
declare variable $dh:GSH_COUNTRIES_COL := "/db/apps/gsh/data/countries-old";

declare function dh:country-label($territoryId as xs:string) as xs:string {
    let $label := normalize-space(collection($dh:GSH_COUNTRIES_COL)/country[id = $territoryId]/label)
    return if ($label != '') then $label else dh:territory-label($territoryId)
};

declare %private function dh:territory-label($territoryId as xs:string) as xs:string {
    string-join(
        for $word in tokenize($territoryId, '-')
        return upper-case(substring($word, 1, 1)) || substring($word, 2),
        ' '
    )
};

declare variable $dh:GSH_TERRITORIES_COL := "/db/apps/gsh/data/territories";

(:~
 : Every role a person held, as production's by-name and by-year listings
 : (hsg-shell's pocom:format-index) list them: every element in POCOM with
 : this person-id, except concurrent-appointments, so other nominees and
 : other appointees count too. Each map has the role's "title", its "years"
 : (start and end year, either may be missing) and the "summary" shown
 : beside the title.
 :
 : Ported from format-index as it is, not as its comments describe it:
 : - title: the role-title-id's singular label, then ", " and the short
 :   name of the contemporary territory, if any (gsh territories first,
 :   countries-old as the fallback);
 : - start date: appointed, then arrived, then (principal officers and
 :   international organizations only) started; the first that is set;
 : - end date: ended, except for Career Ambassador, which has none;
 : - summary: "start-end", one year when both are the same or only one is
 :   known, else the role's own note (production's test for "no castable
 :   date" is always true on a role with several date elements, so the
 :   note shows whenever there are no years; it can be empty), else "no
 :   date on record". A missing end
 :   date is not "present": the database is not kept up to date (see the
 :   hiatus notice);
 : - order: by the first known year, roles with none last, ties in
 :   order of the record's path (collection, then file name), which is
 :   the order production's database returns them in; this instance
 :   returns collections in load order instead.
 : Dates are range-indexed as xs:date, so they are tested with string(),
 : never compared with '' directly.
 :)
declare function dh:person-roles($personId as xs:string) as map(*)* {
    (: Filtered in a where clause: a parent:: or self:: test in a
       predicate on this path, and root() on the result, each cost eXist
       ~15 ms a person (6 s for the "s" listing) :)
    for $role in collection($dh:POCOM_COL)//person-id[. = $personId]/..
    where not($role/self::concurrent-appointments)
    let $collection := util:collection-name($role)
    let $role-class :=
        if (ends-with($collection, '/positions-principals')) then 'principal-position'
        else if (ends-with($collection, '/missions-orgs')) then 'org-mission'
        else 'country-mission'
    let $role-title-id := string($role/role-title-id)
    let $territory-id := normalize-space($role/contemporary-territory-id)
    let $title := string-join((
        collection($dh:POCOM_COL)//id[. = $role-title-id]/../names/singular ! normalize-space(.),
        if ($territory-id != '') then
            (
                collection($dh:GSH_TERRITORIES_COL)/territory[id = $territory-id]/short-form-name,
                collection($dh:GSH_COUNTRIES_COL)/country[id = $territory-id]/label
            )[1] ! normalize-space(.)
        else ()
    ), ', ')
    let $start-date :=
        if ($role-class = ('principal-position', 'org-mission')) then
            ($role/appointed/date, $role/arrived/date, $role/started/date)[string(.) != ''][1]
        else
            ($role/appointed/date, $role/arrived/date)[string(.) != ''][1]
    let $end-date := if ($role-title-id = 'career-ambassador') then () else $role/ended/date
    let $years :=
        for $date in ($start-date, $end-date) ! string(.)
        return
            if ($date castable as xs:date) then year-from-date(xs:date($date))
            else if (matches($date, '^\d{4}-\d{2}$')) then xs:integer(substring($date, 1, 4))
            else ()
    let $summary :=
        if (exists($years)) then
            if (min($years) ne max($years)) then min($years) || '&#8211;' || max($years)
            else string(min($years))
        else if (exists($role/note)) then
            normalize-space(string-join($role/note/text(), '; '))
        else
            'no date on record'
    stable order by $years[1] empty greatest, $collection, util:document-name($role)
    return map {
        "title": $title,
        "years": $years,
        "summary": $summary
    }
};

declare function dh:person-service-record($personId as xs:string) as element(ul) {
    dh:person-service-record($personId, ())
};

(:~
 : $highlightYear marks whichever role(s) span that year (#1138's by-year
 : listing, production's bold entries) with a semantic class -- the
 : ticket's own rework note, replacing hsg-shell's bold-inline-style
 : highlighting. () for #1137's by-name listing and #1141's person page,
 : which don't highlight anything.
 :)
declare function dh:person-service-record($personId as xs:string, $highlightYear as xs:integer?) as element(ul) {
    <ul class="usa-collection">
    {
        for $role in dh:person-roles($personId)
        let $is-current :=
            exists($highlightYear) and exists($role?years)
            and $highlightYear ge min($role?years) and $highlightYear le max($role?years)
        return
            <li class="usa-collection__item{if ($is-current) then ' usa-collection__item--current' else ()}">
                <div class="usa-collection__body">
                    <h3 class="usa-collection__heading">{$role?title}</h3>
                    {if ($role?summary != '') then <p class="usa-collection__meta">{$role?summary}</p> else ()}
                </div>
            </li>
    }
    </ul>
};

(:~
 : Name with life dates as production writes them (hsg-shell's
 : pocom:person-name-birth-death): "c. " before a low-precision birth
 : year, "?" for an unknown birth, an empty death for a living person,
 : "?" only when the death is marked unknown: "(1938–)", "(?–)".
 :)
declare function dh:person-name-birth-death($person as element(person)?) as xs:string {
    let $birth :=
        $person/birth ! (
            if (normalize-space(.) != '') then
                (if (@precision = 'low') then 'c. ' else '') || normalize-space(.)
            else '?'
        )
    let $death :=
        $person/death ! (
            if (@type = 'unknown' and normalize-space(.) = '') then '?' else normalize-space(.)
        )
    return dh:person-name($person) || ' (' || string-join($birth) || '&#8211;' || string-join($death) || ')'
};

(:~
 : Canonical id for a superseded old-id (#1141's 63-old-id 302 requirement),
 : e.g. verveer-melanne's recorded old-id verveer-mellane. Same collection
 : scan technique as dh:person-doc.
 :)
declare function dh:person-canonical-id-for-old-id($oldId as xs:string) as xs:string? {
    collection($dh:POCOM_COL || "/people")/person[old-ids/old-id = $oldId][1]/id/string()
};

(:~
 : Whether the person has a secretary-bios TEI biography (69 of them,
 : filename = person-id). Drives the template's choice between the
 : biography-as-main-content layout and the record-only layout with the
 : hiatus notice -- kept in the template ([% if %] can't call into a
 : template partial from XQuery) rather than folded into
 : dh:person-page-content below.
 :)
declare function dh:person-has-bio($personId as xs:string) as xs:boolean {
    doc-available($dh:OP_COL || "/secretary-bios/" || $personId || ".xml")
};

declare function dh:person-trail($context as map(*)) as map(*)+ {
    let $personId := $context?request?parameters?personId
    let $person := dh:person-doc($personId)
    return hsg:section-trail("departmenthistory", (
        map { "label": "People", "href": "/departmenthistory/people" },
        map { "label": dh:person-name($person) }
    ))
};

(:~
 : Main content: the TEI biography (rendered through the base ODD's
 : mode='division' pass-through, same technique as historicaldocuments'
 : back-matter divisions -- a single-document, single-page article needs no
 : new ODD work) plus the POCOM record as a sidebar summary when a biography
 : exists; the POCOM record alone, as the page's main content, otherwise.
 : dh:person-has-bio in the template decides which -- this function only
 : renders whichever main-content body was asked for.
 :)
(:~
 : Split from the body (below) so the template can insert the hiatus notice
 : between the heading and the body on the no-bio branch, matching
 : hsg-shell's layout -- name heading, then the notice, then the record.
 :)
declare function dh:person-heading($context as map(*)) as element(h1) {
    let $personId := $context?request?parameters?personId
    let $person := dh:person-doc($personId)
    return
        if (dh:person-has-bio($personId)) then
            <h1>Biographies of the Secretaries of State: {dh:person-name-birth-death($person)}</h1>
        else
            <h1>{dh:person-name-birth-death($person)}</h1>
};

declare function dh:person-body($context as map(*)) as element()+ {
    let $personId := $context?request?parameters?personId
    return
        if (dh:person-has-bio($personId)) then
            let $bio := doc($dh:OP_COL || "/secretary-bios/" || $personId || ".xml")
            return page:transform($bio/tei:TEI, map { "mode": "division" })
        else
            dh:person-record($context, $personId)
};

(:~
 : The right sidebar of a Secretary's biography (OP#1599), as in
 : hsg-shell's person.xml: "From Principal Officers and Chiefs of Mission",
 : with the life dates, then the record hsg-shell's pocom:person-entry
 : shows (dh:person-career-lines, dh:person-record-items). Empty for a
 : person with no biography, whose page is the record itself.
 :)
declare function dh:person-pocom-panel($context as map(*)) as element(div)? {
    let $personId := $context?request?parameters?personId
    where dh:person-has-bio($personId)
    let $person := dh:person-doc($personId)
    let $born :=
        $person/birth ! (
            if (normalize-space(.) != '') then
                (if (@precision = 'low') then 'c. ' else '') || normalize-space(.)
            else '?'
        )
    let $died :=
        if ($person/death/@type = 'unknown') then '?'
        else normalize-space($person/death)
    let $career := dh:person-career-lines($person)
    return
        <div class="hsg-panel hsg-pocom-panel" id="pocom-data">
            <h2 class="hsg-sidebar-title">From Principal Officers and Chiefs of Mission</h2>
            <p>{'Born ' || ($born, '?')[1]}{if ($died != '') then (<br/>, 'Died ' || $died) else ()}</p>
            {
                if (exists($career)) then
                    <p class="hsg-pocom-panel__career">{for $line at $i in $career return (if ($i gt 1) then <br/> else (), $line)}</p>
                else ()
            }
            <ul class="hsg-list-group">{dh:person-record-items($context, $personId, "hsg-list-group-item")}</ul>
        </div>
};

(:~
 : The page of a person with no biography (OP#1599): the record as
 : hsg-shell's pocom:person-entry shows it, below the name and the hiatus
 : notice: career type and state of residence, then every role with its
 : dates and notes, concurrent appointments grouped.
 :)
declare function dh:person-record($context as map(*), $personId as xs:string) as element(div) {
    let $career := dh:person-career-lines(dh:person-doc($personId))
    return
        <div class="hsg-pocom-record" id="pocom-record">
            {
                if (exists($career)) then
                    <p class="hsg-pocom-record__career">{for $line at $i in $career return (if ($i gt 1) then <br/> else (), $line)}</p>
                else ()
            }
            <ol class="hsg-pocom-record__roles">{dh:person-record-items($context, $personId, ())}</ol>
        </div>
};

(:~
 : A person's career type and state(s) of residence, as hsg-shell's
 : pocom:person-entry writes them: no career type before 1915, "(Unknown
 : career type)" for a code not in the code table.
 :)
declare function dh:person-career-lines($person as element(person)?) as xs:string* {
    let $career :=
        if (empty($person) or $person/career-type = 'pre-1915') then ()
        else (
            doc($dh:POCOM_COL || "/code-tables/career-appointee-codes.xml")//item[value = $person/career-type]/label ! normalize-space(.),
            '(Unknown career type)'
        )[1]
    let $residence :=
        for $state in $person/residence/state-id[normalize-space(.) != '']
        return normalize-space(doc($dh:POCOM_COL || "/code-tables/us-state-codes.xml")//item[value = $state]/label)
    return (
        $career,
        if (count($residence) gt 1) then 'States of Residence: ' || string-join($residence, ', ')
        else if (exists($residence)) then 'State of Residence: ' || $residence
        else ()
    )
};

(:~
 : Every role a person held, as hsg-shell's pocom:format-roles lists them:
 : by the first date on record, and each set of concurrent appointments as
 : one "Concurrent Appointments" entry with its roles in a lettered list,
 : each noting the others ("Also accredited to Greece and Serbia;
 : resident at Athens."). $itemClass is the class of each entry, if any.
 :
 : The order is hsg-shell's (pocom:sort-roles, pocom:summarize-other-
 : concurrent-appointments): by the first date on record, compared as a
 : string; anything that ties, and the lists of other countries and
 : organizations, in database document order. hsg-shell's database returns
 : documents by path, collection then file name (dh:person-roles), and this
 : instance in load order, so document order is made explicit here with
 : dh:document-order.
 :)
declare function dh:person-record-items($context as map(*), $personId as xs:string, $itemClass as xs:string?) as element(li)* {
    let $roles :=
        for $role in collection($dh:POCOM_COL)//person-id[. = $personId]/..
        where not($role/self::concurrent-appointments)
        return $role
    let $groups := collection($dh:POCOM_COL || "/concurrent-appointments")/concurrent-appointments[person-id = $personId]
    let $items := (
        for $group in $groups
        let $members := $roles[id = $group/chief-id]
        where exists($members)
        return map { "date": min($members ! dh:role-first-date(.)), "group": $group, "roles": $members },
        for $role in $roles[not(id = $groups/chief-id)]
        return map { "date": dh:role-first-date($role), "roles": $role }
    )
    for $item in $items
    order by $item?date empty greatest, dh:document-order(head($item?roles))
    return
        if (exists($item?group)) then
            <li>
                {if ($itemClass) then attribute class { $itemClass } else ()}
                <p class="hsg-pocom-concurrent__label"><em>Concurrent Appointments</em></p>
                <ol class="hsg-pocom-concurrent" type="a">
                {
                    for $role in $item?roles
                    order by dh:role-first-date($role) empty greatest, dh:document-order($role)
                    return dh:person-pocom-role($context, $role, dh:concurrent-note($item?group, $role/id), ())
                }
                </ol>
            </li>
        else
            dh:person-pocom-role($context, $item?roles, (), $itemClass)
};

(:~
 : A record's place in hsg-shell's database document order: its path,
 : collection then file name, then its position in its file.
 :)
declare %private function dh:document-order($record as element()) as xs:string {
    util:collection-name($record) || "/" || util:document-name($record) || "#"
        || format-number(count($record/preceding::*), '00000000')
};

declare %private function dh:role-first-date($role as element()) as xs:string? {
    ($role//date[string(.) != ''])[1] ! string(.)
};

(:~
 : hsg-shell's pocom:summarize-other-concurrent-appointments: the other
 : countries of a concurrent appointment and where the chief resided, or
 : the other international organizations.
 :)
declare %private function dh:concurrent-note($group as element(concurrent-appointments), $excludedId as xs:string) as xs:string {
    let $others := $group/chief-id[. != $excludedId]
    let $country-chiefs := collection($dh:POCOM_COL || "/missions-countries")//chief[id = $others]
    let $org-chiefs := collection($dh:POCOM_COL || "/missions-orgs")//chief[id = $others]
    return
        if (exists($country-chiefs)) then
            'Also accredited to '
            || dh:join-with-and(
                for $chief in $country-chiefs
                order by dh:document-order($chief)
                return dh:territory-short-name(normalize-space($chief/contemporary-territory-id))
            )
            || '; resident at '
            || normalize-space((collection("/db/apps/gsh/data/locales")/locale[id = $group/resident-at/locale-id]/name)[1])
            || '.'
        else if (exists($org-chiefs)) then
            'Also accredited as ' || dh:join-with-and(
                for $chief in $org-chiefs
                order by dh:document-order($chief)
                return normalize-space(root($chief)/org-mission/names/singular)
            ) || '.'
        else ''
};

declare %private function dh:join-with-and($words as xs:string*) as xs:string {
    let $count := count($words)
    return
        if ($count le 1) then string($words)
        else if ($count = 2) then string-join($words, ' and ')
        else string-join(subsequence($words, 1, $count - 1), ', ') || ', and ' || $words[last()]
};

(:~ A territory's short name: gsh territories first, countries-old as the fallback. :)
declare %private function dh:territory-short-name($territoryId as xs:string) as xs:string? {
    if ($territoryId = '') then ()
    else
        (
            collection($dh:GSH_TERRITORIES_COL)/territory[id = $territoryId]/short-form-name,
            collection($dh:GSH_COUNTRIES_COL)/country[id = $territoryId]/label
        )[normalize-space(.) != ''][1] ! normalize-space(.)
};

(:~
 : One role in a person's record, as hsg-shell's pocom:format-role: its
 : title linked to the position's page (a principal officer's role, a
 : country's or an international organization's chiefs of mission), then
 : each date on record with its label, then the role's notes, with
 : $extraNote (a concurrent appointment's) after them.
 :)
declare %private function dh:person-pocom-role($context as map(*), $role as element(), $extraNote as xs:string?, $itemClass as xs:string?) as element(li) {
    let $collection := util:collection-name($role)
    let $role-title-id := normalize-space($role/role-title-id)
    let $role-title := normalize-space((collection($dh:POCOM_COL)//id[. = $role-title-id]/../names/singular)[1])
    let $mission := root($role)/*
    let $where := dh:territory-short-name(normalize-space($role/contemporary-territory-id))
    let $link :=
        if (ends-with($collection, '/missions-countries')) then
            map {
                "href": "/departmenthistory/people/chiefsofmission/" || $mission/territory-id,
                "label": $role-title || (if (exists($where)) then ' (' || $where || ')' else '')
            }
        else if (ends-with($collection, '/missions-orgs')) then
            map {
                "href": "/departmenthistory/people/chiefsofmission/" || $mission/id,
                "label": dh:chief-role-label($role-title-id)
                    || (if ($role-title-id = 'charge-daffaires-ad-interim') then ' (' || normalize-space($mission/names/singular) || ')' else '')
            }
        else
            map {
                "href": "/departmenthistory/people/principalofficers/" || $role-title-id,
                "label": $role-title
            }
    let $events :=
        if (ends-with($collection, '/positions-principals')) then
            (['appointed', 'Appointed'], ['started', 'Entry on Duty'], ['ended', 'Termination of Appointment'])
        else if ($role-title-id = 'charge-daffaires-ad-interim') then
            (['started', 'Began Service'], ['arrived', 'Assumed Charge'], ['ended', 'Ended Service'])
        else
            (['appointed', 'Appointed'], ['arrived', 'Assumed Charge'], ['started', 'Presentation of Credentials'], ['ended', 'Termination of Mission'])
    let $dates :=
        for $event in $events
        let $element := $role/*[local-name() = $event?1]
        where string($element/date) != ''
        return normalize-space($event?2 || ': ' || string-join($element/note, ' ') || ' ' || dh:date-to-english(string($element/date)))
    let $notes := normalize-space(string-join(($role/note, $extraNote), ' '))
    return
        <li id="{$role/id}">
            {if ($itemClass) then attribute class { $itemClass } else ()}
            <a href="{$context?context-path}{$link?href}">{$link?label}</a>
            {
                if (exists($dates)) then
                    <p class="hsg-pocom-role__dates">{for $date at $i in $dates return (if ($i gt 1) then <br/> else (), $date)}</p>
                else (),
                if ($notes != '') then <p class="hsg-pocom-role__note"><em>{$notes}</em></p> else ()
            }
        </li>
};

(:~
 : #1137/#1138 share this: the A-Z browse (surname-initial subcollections)
 : and the chronological browse (all role date ranges) both list people with
 : the same per-person nested role summary. dh:person-service-record, built
 : for #1141's own page, is that one shared formatter -- the ticket's own
 : "extract one formatter" instruction, done by reuse rather than a new
 : function.
 :)

(:~
 : People are stored in per-surname-initial subcollections
 : (pocom/people/{a..z}), one eXist collection listing rather than
 : hsg-shell's distinct-values() scan over every surname in the 4,260-person
 : collection -- same result (confirmed: 25 letters present, no "x"), cheaper
 : to compute.
 :)
declare function dh:people-letters() as xs:string* {
    for $letter in xmldb:get-child-collections($dh:POCOM_COL || "/people")
    order by $letter
    return $letter
};

declare function dh:people-by-letter($letter as xs:string) as element(person)* {
    for $person in collection($dh:POCOM_COL || "/people/" || $letter)/person
    order by $person/id
    return $person
};

(:~
 : Career-officer marker (career-type = 'career' or 'both'), a plain "*"
 : prefix matching hsg-shell's pocom:format-index. Shared by the by-name and
 : by-year listings.
 :)
declare function dh:people-list($context as map(*), $people as element(person)*) as element(ul) {
    dh:people-list($context, $people, ())
};

declare function dh:people-list($context as map(*), $people as element(person)*, $highlightYear as xs:integer?) as element(ul) {
    <ul class="usa-collection">
    {
        for $person in $people
        let $marker := if ($person/career-type = ('career', 'both')) then '* ' else ()
        return
            <li class="usa-collection__item">
                <div class="usa-collection__body">
                    <h3 class="usa-collection__heading">
                        <a href="{$context?context-path}/departmenthistory/people/{$person/id}">{$marker}{dh:person-name-birth-death($person)}</a>
                    </h3>
                    {dh:person-service-record($person/id/string(), $highlightYear)}
                </div>
            </li>
    }
    </ul>
};

(:~
 : The A-Z bar of the by-name listing (modules/templates/alpha.xqm), on
 : the index and on every letter page: each letter links to its page,
 : letters with no people (X) are grayed out, and on a letter page that
 : letter is marked current. The letter pages keep their previous/next
 : pager at the bottom.
 :
 : @param $current the letter of the page shown (lower case), or empty on
 :        the index
 :)
declare function dh:people-by-name-nav($context as map(*), $current as xs:string?) as element(nav) {
    alpha:nav(
        dh:people-letters() ! upper-case(.),
        function($letter) { $context?context-path || "/departmenthistory/people/by-name/" || lower-case($letter) },
        upper-case($current)
    )
};

declare function dh:people-by-name-prev-next($context as map(*), $letter as xs:string) as element(nav)? {
    let $letters := dh:people-letters()
    let $pos := index-of($letters, $letter)[1]
    let $prev := if ($pos > 1) then $letters[$pos - 1] else ()
    let $next := if ($pos < count($letters)) then $letters[$pos + 1] else ()
    return
        if (empty($prev) and empty($next)) then ()
        else
            <nav aria-label="Pagination" class="usa-pagination">
                <ul class="usa-pagination__list">
                {
                    if (exists($prev)) then
                        <li class="usa-pagination__item usa-pagination__arrow">
                            <a href="{$context?context-path}/departmenthistory/people/by-name/{$prev}" class="usa-pagination__link usa-pagination__previous-page">
                                <pb-i18n key="odd.previous">Previous</pb-i18n> ({upper-case($prev)})
                            </a>
                        </li>
                    else (),
                    if (exists($next)) then
                        <li class="usa-pagination__item usa-pagination__arrow">
                            <a href="{$context?context-path}/departmenthistory/people/by-name/{$next}" class="usa-pagination__link usa-pagination__next-page">
                                <pb-i18n key="odd.next">Next</pb-i18n> ({upper-case($next)})
                            </a>
                        </li>
                    else ()
                }
                </ul>
            </nav>
};

declare function dh:people-by-name-trail($context as map(*), $letter as xs:string?) as map(*)+ {
    let $trail := (
        map { "label": "People", "href": "/departmenthistory/people" },
        map { "label": "By Name", "href": "/departmenthistory/people/by-name" }
    )
    return
        if (empty($letter)) then
            hsg:section-trail("departmenthistory", $trail)
        else
            hsg:section-trail("departmenthistory", ($trail, map { "label": "Starting with " || upper-case($letter) }))
};

(:~
 : #1138. Range fixed at 1778-present per the ticket's own stated range,
 : rather than min()/max() over every date in POCOM: the ticket notes this
 : computation "needs range indexes on the pocom collection to perform" --
 : indexes this app doesn't own (pocom is a foreign collection, its
 : collection.xconf isn't this app's to change) -- and 1778 is already the
 : documented start of the record. Cheaper and no less correct.
 :)
declare variable $dh:PEOPLE_BY_YEAR_MIN := 1778;

declare function dh:people-by-year-max() as xs:integer {
    year-from-date(current-date())
};

(:~
 : Everyone with a dated event in $year, as production selects them
 : (hsg-shell's pocom:year): any POCOM record with one date on or after
 : January 1 of the year and one before January 1 of the next. Roles
 : with no started date count too, so 1778 lists Benjamin Franklin
 : (appointed 1778, no started date). Both comparisons use the
 : range index on date. Ordered by id, as production does.
 :)
declare function dh:people-active-in-year($year as xs:integer) as element(person)* {
    let $year-start := xs:date(format-number($year, '0000') || '-01-01')
    let $year-end := xs:date(format-number($year + 1, '0000') || '-01-01')
    let $roles-in-year :=
        collection($dh:POCOM_COL)//*[date >= $year-start]/..
            intersect
        collection($dh:POCOM_COL)//*[date < $year-end]/..
    let $personIds := distinct-values($roles-in-year/person-id)
    for $person in collection($dh:POCOM_COL || "/people")/person[id = $personIds]
    order by $person/id
    return $person
};

(:~
 : Year links for the by-year index, grouped by decade (#1138's "decade-
 : grouped year links"). One <section> per decade rather than hsg-shell's
 : 3-column split, a presentational detail skipped for this pass.
 :)
declare function dh:people-by-year-nav($context as map(*)) as element(div) {
    <div class="people-by-year-nav">
    {
        for $year in $dh:PEOPLE_BY_YEAR_MIN to dh:people-by-year-max()
        let $decade := $year idiv 10 * 10
        group by $decade
        order by $decade
        return
            <section>
                <h2>{$decade}s</h2>
                <ul class="usa-list usa-list--unstyled">
                {
                    for $y in $year
                    order by $y
                    return
                        <li><a href="{$context?context-path}/departmenthistory/people/by-year/{$y}">{$y}</a></li>
                }
                </ul>
            </section>
    }
    </div>
};

declare function dh:people-by-year-prev-next($context as map(*), $year as xs:integer) as element(nav)? {
    let $prev := if ($year > $dh:PEOPLE_BY_YEAR_MIN) then $year - 1 else ()
    let $next := if ($year < dh:people-by-year-max()) then $year + 1 else ()
    return
        if (empty($prev) and empty($next)) then ()
        else
            <nav aria-label="Pagination" class="usa-pagination">
                <ul class="usa-pagination__list">
                {
                    if (exists($prev)) then
                        <li class="usa-pagination__item usa-pagination__arrow">
                            <a href="{$context?context-path}/departmenthistory/people/by-year/{$prev}" class="usa-pagination__link usa-pagination__previous-page">
                                <pb-i18n key="odd.previous">Previous</pb-i18n> ({$prev})
                            </a>
                        </li>
                    else (),
                    if (exists($next)) then
                        <li class="usa-pagination__item usa-pagination__arrow">
                            <a href="{$context?context-path}/departmenthistory/people/by-year/{$next}" class="usa-pagination__link usa-pagination__next-page">
                                <pb-i18n key="odd.next">Next</pb-i18n> ({$next})
                            </a>
                        </li>
                    else ()
                }
                </ul>
            </nav>
};

declare function dh:people-by-year-trail($context as map(*), $year as xs:integer?) as map(*)+ {
    let $trail := (
        map { "label": "People", "href": "/departmenthistory/people" },
        map { "label": "By Year", "href": "/departmenthistory/people/by-year" }
    )
    return
        if (empty($year)) then
            hsg:section-trail("departmenthistory", $trail)
        else
            hsg:section-trail("departmenthistory", ($trail, map { "label": xs:string($year) }))
};

(:~
 : #1139. Positions grouped by the role-category code table, in the code
 : table's own order (Secretaries, Assistant Secretaries, Deputy
 : Secretaries, Under Secretaries, Ambassadors at Large, ... Discontinued);
 : "country" and "international-organization" categories excluded per the
 : ticket -- those are #1140's chiefs-of-mission roles, confirmed by
 : checking role-category-codes.xml directly (11 categories total, these
 : two are the only ones missions-countries/missions-orgs data uses).
 :)
declare function dh:principal-officers-index($context as map(*)) as element(div) {
    let $categories := doc($dh:POCOM_COL || "/code-tables/role-category-codes.xml")//item[not(value = ('country', 'international-organization'))]
    return
        <div class="principal-officers-index">
        {
            for $cat in $categories
            let $positions :=
                for $pp in collection($dh:POCOM_COL || "/positions-principals")/principal-position[category = $cat/value]
                order by $pp/names/plural
                return $pp
            where exists($positions)
            return
                <section>
                    <h2>{normalize-space($cat/label)}</h2>
                    <ul class="usa-list usa-list--unstyled">
                    {
                        for $pp in $positions
                        return
                            <li>
                                <a href="{$context?context-path}/departmenthistory/people/principalofficers/{$pp/id}">{normalize-space($pp/names/plural)}</a>
                            </li>
                    }
                    </ul>
                </section>
        }
        </div>
};

declare function dh:principal-position-doc($roleId as xs:string) as element(principal-position)? {
    let $path := $dh:POCOM_COL || "/positions-principals/" || $roleId || ".xml"
    return if (doc-available($path)) then doc($path)/principal-position else ()
};

(:~
 : A record's <description> is quasi-rich-text (div/p/hi only, confirmed by
 : scanning every positions-principals description's element vocabulary) --
 : not TEI, so no ODD applies, but structured enough to walk directly rather
 : than treat as opaque. hi -> em is the only element with no direct HTML
 : equivalent; div/p pass through unchanged.
 :)
declare function dh:render-record-richtext($nodes as node()*) as node()* {
    for $n in $nodes
    return
        typeswitch($n)
            case element(div) return <div>{dh:render-record-richtext($n/node())}</div>
            case element(p) return <p>{dh:render-record-richtext($n/node())}</p>
            case element(hi) return <em>{dh:render-record-richtext($n/node())}</em>
            case text() return $n
            default return dh:render-record-richtext($n/node())
};

(:~
 : The heading is separate from the body so the template can put the POCOM
 : hiatus notice between them, as production does.
 :)
declare function dh:principal-officers-role-title($context as map(*)) as xs:string {
    normalize-space(dh:principal-position-doc($context?request?parameters?roleId)/names/plural)
};

declare function dh:principal-officers-role-content($context as map(*)) as element()* {
    let $roleId := $context?request?parameters?roleId
    let $position := dh:principal-position-doc($roleId)
    return (
        dh:render-record-richtext($position/description/div),
        dh:principal-position-officeholders($context, $position)
    )
};

declare function dh:principal-officers-trail($context as map(*)) as map(*)+ {
    let $roleId := $context?request?parameters?roleId
    let $trail := (map { "label": "People", "href": "/departmenthistory/people" }, map { "label": "Principal Officers By Title", "href": "/departmenthistory/people/principalofficers" })
    return
        if (empty($roleId)) then
            hsg:section-trail("departmenthistory", $trail)
        else
            hsg:section-trail("departmenthistory", ($trail, map { "label": normalize-space(dh:principal-position-doc($roleId)/names/plural) }))
};

(:~
 : #1140. By-country index driven directly by missions-countries' own
 : territory-ids, not by porting hsg-shell's countries-old ISO2 suppression
 : list (aw/bm/bt/ky/xa/cw/hk/kp/kr/xj/qr/tw/xd/us/an/ps) -- verified live
 : that the two approaches produce the exact same 199-country set (a set
 : comparison both ways came back empty), so driving from the collection
 : that actually has mission data is equivalent and doesn't require carrying
 : forward an unexplained magic list. Rendered as the shared alphabetical
 : listing (modules/templates/alpha.xqm), as on /countries/all; this drops
 : the reference site's two-column split by letter group.
 :)
declare function dh:chiefs-by-country-list($context as map(*)) as element()+ {
    let $items :=
        for $mission in collection($dh:POCOM_COL || "/missions-countries")/country-mission
        let $label := dh:country-label($mission/territory-id)
        order by $label
        return <li><a href="{$context?context-path}/departmenthistory/people/chiefsofmission/{$mission/territory-id/string()}">{$label}</a></li>
    return alpha:listing(alpha:groups($items), "columns", 2)
};

declare function dh:chiefs-by-organization-list($context as map(*)) as element(ul) {
    <ul class="usa-list usa-list--unstyled">
    {
        for $org in collection($dh:POCOM_COL || "/missions-orgs")/org-mission
        order by $org/names/plural
        return
            <li><a href="{$context?context-path}/departmenthistory/people/chiefsofmission/{$org/id}">{normalize-space($org/names/plural)}</a></li>
    }
    </ul>
};

declare function dh:chiefs-country-doc($id as xs:string) as element(country-mission)? {
    let $path := $dh:POCOM_COL || "/missions-countries/" || $id || ".xml"
    return if (doc-available($path)) then doc($path)/country-mission else ()
};

declare function dh:chiefs-org-doc($id as xs:string) as element(org-mission)? {
    let $path := $dh:POCOM_COL || "/missions-orgs/" || $id || ".xml"
    return if (doc-available($path)) then doc($path)/org-mission else ()
};

(:~
 : A country-mission chief's role-title-id points into roles-country-chiefs
 : (e.g. "ambassador", "minister-resident"); an org-mission chief's
 : role-title-id is self-referential -- it's the org-mission's own id (e.g.
 : "representative-to-un" for a UN chief), confirmed live: the first lookup
 : alone left every org-mission chief's position label blank. Checking both
 : sources makes this one function usable from dh:mission-chiefs-list for
 : either mission type.
 :)
declare function dh:chief-role-label($roleTitleId as xs:string) as xs:string {
    let $country-role := normalize-space(collection($dh:POCOM_COL || "/roles-country-chiefs")/role[id = $roleTitleId]/names/singular)
    return
        if ($country-role != '') then $country-role
        else normalize-space(collection($dh:POCOM_COL || "/missions-orgs")/org-mission[id = $roleTitleId]/names/singular)
};

(:~
 : Chiefs list for a country-mission or org-mission -- both use the same
 : <chiefs><chief|mission-note>*</chiefs> shape (confirmed for missions-orgs
 : too, not just missions-countries). Document order is preserved
 : deliberately, per the ticket's explicit warning: it is curation, not an
 : accidental omission of a sort. A mission-note interleaved between chiefs
 : renders as a slim info alert in place, not sorted to the end.
 :
 : $currentTerritoryId is empty for an org-mission (no territory to
 : annotate against); for a country-mission, a chief's own
 : contemporary-territory-id is only shown when it differs from the
 : mission's, flagging a historical-territory rename.
 :)
(:~
 : A POCOM date in words, as hsg-shell's app:date-to-english: "May 4,
 : 1935" for a full date, "May 1935" for a year and month, anything else
 : (a bare year, empty) as it is.
 :)
declare function dh:date-to-english($date as xs:string) as xs:string {
    if ($date castable as xs:date) then
        format-date(xs:date($date), '[MNn] [D], [Y0001]', 'en', (), 'US')
    else if (matches($date, '^\d{4}-\d{2}$')) then
        format-date(xs:date($date || '-01'), '[MNn] [Y0001]', 'en', (), 'US')
    else
        $date
};

declare function dh:mission-chiefs-list($context as map(*), $chiefsAndNotes as element()*, $currentTerritoryId as xs:string?) as element(ul) {
    <ul class="usa-collection">
    {
        for $entry in $chiefsAndNotes
        return
            if ($entry/self::chief) then
                let $chief := $entry
                let $person := dh:person-doc($chief/person-id)
                let $position-label := dh:chief-role-label($chief/role-title-id)
                let $start-date := ($chief/started/date, $chief/arrived/date, $chief/appointed/date)[normalize-space(.) != ''][1]
                let $end-date := normalize-space($chief/ended/date)
                let $dates :=
                    if (exists($currentTerritoryId)) then
                        (: country missions: full dates, as hsg-shell's
                           pocom:chiefs-by-country-id writes them; an open
                           end leaves the dash :)
                        let $start-english := dh:date-to-english(normalize-space($start-date))
                        let $end-english := dh:date-to-english($end-date)
                        return if ($start-english = $end-english) then $start-english else $start-english || '&#8211;' || $end-english
                    else
                        substring(normalize-space($start-date), 1, 4) || '&#8211;' || (if ($end-date != '') then substring($end-date, 1, 4) else 'present')
                let $contemporary-territory := normalize-space($chief/contemporary-territory-id)
                let $territory-note :=
                    if ($contemporary-territory != '' and $contemporary-territory != $currentTerritoryId) then
                        ', ' || dh:country-label($contemporary-territory)
                    else ()
                return
                    <li class="usa-collection__item">
                        <div class="usa-collection__body">
                            <h3 class="usa-collection__heading">
                                <a href="{$context?context-path}/departmenthistory/people/{$chief/person-id}">{dh:person-name-birth-death($person)}</a>
                            </h3>
                            <p class="usa-collection__meta">
                                {$position-label}{$territory-note}, {$dates}
                            </p>
                        </div>
                    </li>
            else
                <li class="usa-collection__item">
                    <div class="usa-alert usa-alert--info usa-alert--slim">
                        <div class="usa-alert__body">
                            <p class="usa-alert__text">{normalize-space($entry/text)}</p>
                        </div>
                    </div>
                </li>
    }
    </ul>
};

(:~
 : "Other Nominees" (country-mission) / "Other Appointees" (org-mission) --
 : same shape, different element name, hence the $label parameter rather
 : than two near-identical functions.
 :)
declare function dh:mission-other-list($context as map(*), $others as element(chief)*, $label as xs:string) as element(div) {
    <div>
        <h2>{$label}</h2>
        {
            if (empty($others)) then
                <p><em>None</em></p>
            else
                <ul class="usa-collection">
                {
                    for $chief in $others
                    let $person := dh:person-doc($chief/person-id)
                    let $position-label := dh:chief-role-label($chief/role-title-id)
                    let $note := normalize-space($chief/note)
                    return
                        <li class="usa-collection__item">
                            <div class="usa-collection__body">
                                <h3 class="usa-collection__heading">
                                    <a href="{$context?context-path}/departmenthistory/people/{$chief/person-id}">{dh:person-name-birth-death($person)}</a>
                                </h3>
                                <p class="usa-collection__meta">{$position-label}{if ($note != '') then ': ' || $note else ()}</p>
                            </div>
                        </li>
                }
                </ul>
        }
    </div>
};

(:~
 : The polymorphic {roleOrCountryId} page (#1140's ticket text: "org-mission,
 : principal-position or country"). org-mission and country are this
 : ticket's own two real targets; a positions-principals id falling through
 : to here is an old-URL-compatibility case (verified: hsg-shell's
 : chiefs-by-role-or-country-id resolves any collection(pocom)//id match,
 : which includes principal-position's own <id>) -- rather than duplicate
 : #1139's rendering, dhapi:chiefs-listing 302s that case to the canonical
 : /principalofficers/{roleId} URL.
 :
 : The <h1> comes from dh:chiefs-listing-title in the template, so the
 : POCOM hiatus notice can sit between the heading and the list.
 :)
declare function dh:chiefs-listing-content($context as map(*)) as element()+ {
    let $id := $context?request?parameters?roleOrCountryId
    let $org := dh:chiefs-org-doc($id)
    return
        if (exists($org)) then (
            dh:render-record-richtext($org/description/div),
            dh:mission-chiefs-list($context, $org/chiefs/*, ()),
            dh:mission-other-list($context, $org/other-appointees/chief, "Other Appointees")
        )
        else
            let $mission := dh:chiefs-country-doc($id)
            (: No "Chiefs of Mission" h2 above the list: the h1 already says
               it, and an organization's page has none either (OP#1615). :)
            return (
                dh:mission-chiefs-list($context, $mission/chiefs/*, $mission/territory-id/string()),
                dh:mission-other-list($context, $mission/other-nominees/chief, "Other Nominees")
            )
};

(:~
 : The page's h1: an organization's plural name, or "Chiefs of Mission for
 : <Country>", as production heads them. The breadcrumb and <title> use
 : the bare name (dh:chiefs-listing-title).
 :)
declare function dh:chiefs-listing-heading($context as map(*)) as xs:string {
    if (exists(dh:chiefs-org-doc($context?request?parameters?roleOrCountryId))) then
        dh:chiefs-listing-title($context)
    else
        "Chiefs of Mission for " || dh:chiefs-listing-title($context)
};

declare function dh:chiefs-listing-title($context as map(*)) as xs:string {
    let $id := $context?request?parameters?roleOrCountryId
    let $org := dh:chiefs-org-doc($id)
    return
        if (exists($org)) then normalize-space($org/names/plural)
        else dh:country-label(dh:chiefs-country-doc($id)/territory-id)
};

(:~
 : Shared prefix for all three new #1140 pages: People > Chiefs of Mission
 : (linking back to #1132's existing hub page at /chiefsofmission).
 :)
declare %private function dh:chiefs-trail() as map(*)+ {
    (map { "label": "People", "href": "/departmenthistory/people" }, map { "label": "Chiefs of Mission", "href": "/departmenthistory/people/chiefsofmission" })
};

(:~
 : Shared by both by-country and by-organization (#1096 optimization pass,
 : one template for both): $kind is "country" or "organization", matching
 : the "kind" request parameter dhapi:chiefs-by-kind synthesizes.
 :)
declare function dh:chiefs-by-kind-trail($context as map(*), $kind as xs:string) as map(*)+ {
    hsg:section-trail("departmenthistory", (dh:chiefs-trail(), map { "label": "By " || (if ($kind = 'country') then "Country" else "Organization") }))
};

declare function dh:chiefs-listing-trail($context as map(*)) as map(*)+ {
    hsg:section-trail("departmenthistory", (dh:chiefs-trail(), map { "label": dh:chiefs-listing-title($context) }))
};

(:~
 : #1142/#1143. Travels and visits are the epic's second, smaller no-ODD
 : record family (21 president-travel files + 34 secretary-travel files +
 : 16 decade-bucketed visit files) -- same "no-ODD" architecture as POCOM,
 : reusing hsg:section-trail and (for the secretary route's old-id 302)
 : dh:person-canonical-id-for-old-id, but its own, simpler collections:
 : travel person-ids share POCOM's people namespace (confirmed:
 : secretary-travels' filenames match POCOM person-ids exactly, e.g.
 : kerry-john-forbes) but the trip/visit data itself lives outside POCOM.
 :)
declare variable $dh:TRAVELS_COL := "/db/apps/travels";
declare variable $dh:VISITS_COL := "/db/apps/visits/data";

declare function dh:travels-collection($role as xs:string) as xs:string {
    $dh:TRAVELS_COL || "/" || $role || "-travels"
};

declare function dh:travels-president-doc() as document-node() {
    doc($dh:TRAVELS_COL || "/presidents/presidents.xml")
};

(:~
 : Office-holders (of the given role) who actually traveled, in term order,
 : each linking to their own listing page. President term years come from
 : the presidents.xml code table; Secretary term years reuse
 : dh:principal-chain-end against secretary.xml (#1136's own merging logic
 : applied here too, for the same reason: a re-appointment marked
 : @treatAsConsecutive should not restart the year range).
 :)
declare function dh:travels-president-office-holders($context as map(*)) as element(ul) {
    let $traveledIds := distinct-values(collection(dh:travels-collection('president'))//trip/@who)
    return
        <ul class="usa-collection">
        {
            for $president in dh:travels-president-doc()/presidents/president[id = $traveledIds]
            let $start-year := year-from-date(xs:date($president/took-office-date))
            let $end-date := normalize-space($president/left-office-date)
            order by $start-year
            return
                <li class="usa-collection__item">
                    <div class="usa-collection__body">
                        <h3 class="usa-collection__heading">
                            <a href="{$context?context-path}/departmenthistory/travels/president/{$president/id}">{normalize-space($president/name)}</a>
                        </h3>
                        <p class="usa-collection__meta">{$start-year}&#8211;{if ($end-date != '') then year-from-date(xs:date($end-date)) else 'present'}</p>
                    </div>
                </li>
        }
        </ul>
};

declare function dh:travels-secretary-office-holders($context as map(*)) as element(ul) {
    let $traveledIds := for $r in xmldb:get-child-resources(dh:travels-collection('secretary')) return replace($r, '\.xml$', '')
    let $secretaryDoc := doc($dh:POCOM_COL || "/positions-principals/secretary.xml")
    return
        <ul class="usa-collection">
        {
            for $personId in $traveledIds
            let $principal := $secretaryDoc//principals/principal[person-id = $personId][1]
            let $person := dh:person-doc($personId)
            let $chain-end := if (exists($principal)) then dh:principal-chain-end($principal, $principal/following-sibling::principal) else ()
            let $start-year := if (exists($principal)) then substring($principal/started/date, 1, 4) else '?'
            let $end-date := if (exists($chain-end)) then normalize-space($chain-end/ended/date) else ''
            order by $start-year
            return
                <li class="usa-collection__item">
                    <div class="usa-collection__body">
                        <h3 class="usa-collection__heading">
                            <a href="{$context?context-path}/departmenthistory/travels/secretary/{$personId}">{dh:person-name($person)}</a>
                        </h3>
                        <p class="usa-collection__meta">{$start-year}&#8211;{if ($end-date != '') then substring($end-date, 1, 4) else 'present'}</p>
                    </div>
                </li>
        }
        </ul>
};

(:~
 : The destinations as the shared alphabetical listing
 : (modules/templates/alpha.xqm), under the page's "By Destination" h2.
 :)
declare function dh:travels-destinations($context as map(*), $role as xs:string) as element()+ {
    let $countries := collection(dh:travels-collection($role))//country
    let $items :=
        (: one entry per distinct label and id, as hsg-shell's
           travels:presidents-destinations / secretaries-destinations
           do: variant labels that share an id ("China" and "China,
           People's Republic of", "U.S.S.R.") each keep their own
           entry, all linking to the same listing :)
        for $country in $countries
        group by $label := normalize-space($country), $id := string($country/@id)
        order by $label
        return <li><a href="{$context?context-path}/departmenthistory/travels/{$role}/{$id}">{$label}</a></li>
    return alpha:listing(alpha:groups($items), "columns", 3)
};

declare function dh:travels-index-trail($context as map(*), $role as xs:string) as map(*)+ {
    hsg:section-trail("departmenthistory", (
        map { "label": "Travels", "href": "/departmenthistory/travels" },
        map { "label": if ($role = 'president') then "Travels of the President" else "Travels of the Secretary" }
    ))
};

(:~
 : #1143. Shared by travels and visits tables (#1144/#1145 reuse this
 : directly): same-day / same-month / same-year / cross-year date-range
 : formatting, ported from hsg-shell's identical logic in both
 : travels-html.xqm's travels-to-table and visits-html.xqm's visits-table --
 : one function instead of two copies.
 :)
declare function dh:humanize-date-range($startDate as xs:string, $endDate as xs:string) as xs:string {
    if (not($startDate castable as xs:date)) then
        'date error'
    else
        let $start := xs:date($startDate)
        return
            if ($startDate = $endDate or not($endDate castable as xs:date)) then
                format-date($start, '[MNn] [D], [Y0001]', 'en', (), 'US')
            else
                let $end := xs:date($endDate)
                return
                    if (year-from-date($start) = year-from-date($end) and month-from-date($start) = month-from-date($end)) then
                        format-date($start, '[MNn] [D]', 'en', (), 'US') || '&#8211;' || format-date($end, '[D], [Y0001]', 'en', (), 'US')
                    else if (year-from-date($start) = year-from-date($end)) then
                        format-date($start, '[MNn] [D]', 'en', (), 'US') || '&#8211;' || format-date($end, '[MNn] [D], [Y0001]', 'en', (), 'US')
                    else
                        format-date($start, '[MNn] [D], [Y0001]', 'en', (), 'US') || '&#8211;' || format-date($end, '[MNn] [D], [Y0001]', 'en', (), 'US')
};

(:~
 : Whether $id resolves as a person (a president in presidents.xml, or a
 : secretary with their own secretary-travels file) rather than a
 : destination-country id -- the polymorphic key #1143's route resolves in
 : this order, person first.
 :)
declare function dh:travels-is-person($role as xs:string, $id as xs:string) as xs:boolean {
    if ($role = 'president') then
        exists(dh:travels-president-doc()/presidents/president[id = $id])
    else
        doc-available(dh:travels-collection('secretary') || "/" || $id || ".xml")
};

declare function dh:travels-trips-by-person($role as xs:string, $id as xs:string) as element(trip)* {
    for $trip in collection(dh:travels-collection($role))//trip[@who = $id]
    order by $trip/start-date
    return $trip
};

declare function dh:travels-trips-by-country($role as xs:string, $countryId as xs:string) as element(trip)* {
    for $trip in collection(dh:travels-collection($role))//trip[country/@id = $countryId]
    order by $trip/start-date
    return $trip
};

(:~
 : Person view suppresses the Name column (redundant with the page title);
 : country view suppresses Country. Matches hsg-shell's travels-to-table
 : $suppress convention exactly -- by-person passed "name", by-country
 : passed "country".
 :)
declare function dh:travels-table($trips as element(trip)*, $suppress as xs:string) as element(table) {
    <table class="usa-table usa-table--striped usa-table--stacked">
        <thead>
            <tr>
                {if ($suppress = 'name') then () else <th scope="col">Name</th>}
                {if ($suppress = 'country') then () else <th scope="col">Country</th>}
                <th scope="col">Locale</th>
                <th scope="col">Remarks</th>
                <th scope="col">Date</th>
            </tr>
        </thead>
        <tbody>
        {
            for $trip in $trips
            return
                <tr>
                    {if ($suppress = 'name') then () else <td data-label="Name">{if (normalize-space($trip/name) != '') then normalize-space($trip/name) else dh:person-name(dh:person-doc($trip/@who))}</td>}
                    {if ($suppress = 'country') then () else <td data-label="Country">{normalize-space($trip/country)}</td>}
                    <td data-label="Locale">{normalize-space($trip/locale)}</td>
                    <td data-label="Remarks">{normalize-space($trip/remarks)}</td>
                    <td data-label="Date">{dh:humanize-date-range(normalize-space($trip/start-date), normalize-space($trip/end-date))}</td>
                </tr>
        }
        </tbody>
    </table>
};

declare function dh:travels-listing-title($role as xs:string, $id as xs:string) as xs:string {
    if (dh:travels-is-person($role, $id)) then
        if ($role = 'president') then
            (: presidents.xml has one entry per term, in term order; a president
               with two non-consecutive terms (Cleveland, Trump) has two, and
               the listing covers both, so it takes the latest term's name :)
            normalize-space(dh:travels-president-doc()/presidents/president[id = $id][last()]/name)
        else
            dh:person-name(dh:person-doc($id))
    else
        normalize-space(dh:travels-trips-by-country($role, $id)[last()]/country)
};

(:~
 : The page's h1. A country's listing names the travels and the place,
 : "Travels of the President to France", as the visits listing heads its
 : own "Visits by Foreign Leaders of France" (OP#1617); a person's
 : listing names whose travels they are, "Travels of President Harry S.
 : Truman", "Travels of Secretary John Forbes Kerry". The <title> and
 : breadcrumb keep the bare name (dh:travels-listing-title), as the visits
 : pages do.
 :)
declare function dh:travels-listing-heading($role as xs:string, $id as xs:string) as xs:string {
    if (dh:travels-is-person($role, $id)) then
        (if ($role = 'president') then "Travels of President " else "Travels of Secretary ")
        || dh:travels-listing-title($role, $id)
    else
        (if ($role = 'president') then "Travels of the President to " else "Travels of the Secretary of State to ")
        || dh:travels-listing-title($role, $id)
};

(:~
 : The hiatus notice is only meaningful for president (#1142's ticket
 : text; the secretary hiatus notice is a static line on the index page,
 : not a per-listing one), so any secretary listing gets false. On the
 : president route it shows on every by-country listing plus the current
 : administration's own by-person listing, matching hsg-shell's
 : request:set-attribute("show-travels-hiatus-notice", ...) condition
 : (exists($current-country-name) or $person-or-country-id = current admin).
 : The role check matters: a secretary id is never a president id, so
 : without it every secretary listing counted as a "country" listing.
 :)
declare function dh:travels-show-president-hiatus($role as xs:string, $id as xs:string) as xs:boolean {
    $role = 'president'
    and (not(dh:travels-is-person('president', $id)) or $id = 'trump-donald-j')
};

(:~
 : No <h1> + notice + table in one function, unlike most other dh:*-content
 : functions: the hiatus notice is a template partial ([% include %]), which
 : can only be pulled in from the template itself (see dh:person-has-bio /
 : #1141 for the same split), so the template checks
 : dh:travels-show-president-hiatus between calling dh:travels-listing-title
 : (for the <h1>) and dh:travels-listing-table (for the trips).
 :)
declare function dh:travels-listing-table($context as map(*), $role as xs:string) as element(table) {
    let $id := $context?request?parameters?personOrCountryId
    return
        if (dh:travels-is-person($role, $id)) then
            dh:travels-table(dh:travels-trips-by-person($role, $id), 'name')
        else
            dh:travels-table(dh:travels-trips-by-country($role, $id), 'country')
};

declare function dh:travels-listing-trail($context as map(*), $role as xs:string) as map(*)+ {
    let $id := $context?request?parameters?personOrCountryId
    return hsg:section-trail("departmenthistory", (
        map { "label": "Travels", "href": "/departmenthistory/travels" },
        map { "label": if ($role = 'president') then "Travels of the President" else "Travels of the Secretary", "href": "/departmenthistory/travels/" || $role },
        map { "label": dh:travels-listing-title($role, $id) }
    ))
};

(:~
 : #1144/#1145. Visits data is decade-bucketed (16 files, visits/data/1870.xml
 : .. 2020.xml, each covering ten years -- confirmed live: 1970.xml holds
 : dates from 1970 through 1979), unlike travels' one-file-per-person.
 : Reuses dh:humanize-date-range unchanged.
 :)
declare function dh:visits-decade-file($year as xs:integer) as xs:string {
    $dh:VISITS_COL || "/" || (($year idiv 10) * 10) || ".xml"
};

declare function dh:visits-is-year($key as xs:string) as xs:boolean {
    matches($key, '^\d{4}')
};

(:~
 : "Last updated" derived from the data (#1144's rework note -- hsg-shell
 : hand-edited this line): the latest last-modified-datetime across every
 : visit record. A handful of records have an empty last-modified-datetime
 : (confirmed live -- casting the raw sequence to xs:dateTime throws
 : FORG0001), filtered out rather than erroring the whole page.
 :)
declare function dh:visits-last-updated() as xs:string {
    let $latest := max(
        for $d in collection($dh:VISITS_COL)/visits/visit/last-modified-datetime
        where normalize-space($d) castable as xs:dateTime
        return xs:dateTime($d)
    )
    return format-dateTime($latest, '[MNn] [Y0001]', 'en', (), 'US')
};

declare function dh:visits-years($context as map(*)) as element(ul) {
    let $years := distinct-values(
        for $date in collection($dh:VISITS_COL)//(start-date | end-date)
        where normalize-space($date) castable as xs:date
        return year-from-date(xs:date($date))
    )
    return
        <ul class="hsg-flow-list">
        {
            for $year in $years
            order by $year
            return
                <li><a href="{$context?context-path}/departmenthistory/visits/{$year}">{$year}</a></li>
        }
        </ul>
};

(:~
 : Distinct visitor-origin labels, each linking to its @id -- or, when a
 : record's <from> carries no @id (none in the current data, but the
 : ticket calls this case out explicitly), marked with a trailing "*"
 : instead of a link, matching hsg-shell's visits:countries exactly.
 : Rendered as the shared alphabetical listing (modules/templates/alpha.xqm),
 : under the page's "By Country" h2.
 :)
declare function dh:visits-countries($context as map(*)) as element()+ {
    let $allFrom := collection($dh:VISITS_COL)/visits/visit/from
    let $items :=
        (: grouped in one pass; the id is the first occurrence's :)
        for $from in $allFrom
        group by $label := string($from)
        let $id := normalize-space($from[1]/@id)
        order by $label
        return
            <li>
            {
                if ($id != '') then
                    <a href="{$context?context-path}/departmenthistory/visits/{$id}">{$label}</a>
                else
                    ($label, ' *')
            }
            </li>
    return alpha:listing(alpha:groups($items), "columns", 3)
};

declare function dh:visits-by-year($year as xs:integer) as element(visit)* {
    let $file := dh:visits-decade-file($year)
    (: doc() raises FODC0002 for a decade without a file on eXist 7 :)
    for $visit in (if (doc-available($file)) then doc($file) else ())/visits/visit[year-from-date(xs:date(start-date)) = $year]
    order by $visit/start-date
    return $visit
};

declare function dh:visits-by-country($countryId as xs:string) as element(visit)* {
    for $visit in collection($dh:VISITS_COL)/visits/visit[from/@id = $countryId]
    order by $visit/start-date
    return $visit
};

declare function dh:visits-table($visits as element(visit)*, $suppressFrom as xs:boolean) as element(table) {
    <table class="usa-table usa-table--striped usa-table--stacked">
        <thead>
            <tr>
                <th scope="col">Visitor</th>
                {if ($suppressFrom) then () else <th scope="col">From</th>}
                <th scope="col">Description</th>
                <th scope="col">Date</th>
            </tr>
        </thead>
        <tbody>
        {
            for $visit in $visits
            return
                <tr>
                    <td data-label="Visitor">{normalize-space($visit/visitor)}</td>
                    {if ($suppressFrom) then () else <td data-label="From">{normalize-space($visit/from)}</td>}
                    <td data-label="Description">{normalize-space($visit/description)}</td>
                    <td data-label="Date">{dh:humanize-date-range(normalize-space($visit/start-date), normalize-space($visit/end-date))}</td>
                </tr>
        }
        </tbody>
    </table>
};

declare function dh:visits-listing-title($key as xs:string) as xs:string {
    if (dh:visits-is-year($key)) then
        "Visits by Foreign Leaders in " || $key
    else
        "Visits by Foreign Leaders of " || normalize-space(dh:visits-by-country($key)[last()]/from)
};

declare function dh:visits-listing-table($key as xs:string) as element(table) {
    if (dh:visits-is-year($key)) then
        dh:visits-table(dh:visits-by-year(xs:integer($key)), false())
    else
        dh:visits-table(dh:visits-by-country($key), true())
};

declare function dh:visits-index-trail($context as map(*)) as map(*)+ {
    hsg:section-trail("departmenthistory", (map { "label": "Visits by Foreign Leaders" }))
};

declare function dh:visits-listing-trail($context as map(*)) as map(*)+ {
    let $key := $context?request?parameters?countryOrYear
    return hsg:section-trail("departmenthistory", (
        map { "label": "Visits by Foreign Leaders", "href": "/departmenthistory/visits" },
        (: the year or the country alone, as production's breadcrumb :)
        map { "label": if (dh:visits-is-year($key)) then $key else normalize-space(dh:visits-by-country($key)[last()]/from) }
    ))
};
