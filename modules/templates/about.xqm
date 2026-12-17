xquery version "3.1";

module namespace about="https://history.state.gov/ns/templates/about";

import module namespace page="http://teipublisher.com/ns/templates/page" at "page.xqm";
import module namespace hsg="https://history.state.gov/ns/templates/hsg" at "hsg.xqm";
import module namespace status="https://history.state.gov/ns/templates/frus-status" at "frus-status.xqm";

declare namespace tei="http://www.tei-c.org/ns/1.0";

(:~
 : FAQ and HAC (#1153/#1154) are single-file TEI monographs, each the only
 : document in its own publication -- so, unlike hsgapi:view-interior, a
 : division cannot be addressed by resolving to its own document via
 : document-uri(root(...)); every division lives in the one file. Mirrors
 : departmenthistory.xqm's dh:monograph-* functions (built for Short
 : History/Buildings, the same single-file shape), except the two
 : publications live in different collections rather than a shared parent
 : (FAQ under other-publications, HAC in its own top-level app), so the
 : lookup is a map, not a path formula.
 :)
declare function about:monograph-doc($publication as xs:string) as document-node() {
    switch ($publication)
        case "faq" return doc("/db/apps/other-publications/faq/faq.xml")
        case "hac" return doc("/db/apps/hac/hac.xml")
        default return error(xs:QName("about:UNKNOWN_PUBLICATION"), "no about publication " || $publication)
};

(:~
 : Short title per publication, for the page title and the breadcrumb:
 : hardcoded, as hsg-shell's $config:PUBLICATIONS map carries its own fixed
 : "title" string per publication ("FAQ - About Us", "Historical Advisory
 : Committee - About Us") independent of the TEI.
 :)
declare function about:monograph-title($publication as xs:string) as xs:string {
    switch ($publication)
        case "faq" return "Frequently Asked Questions"
        case "hac" return "Historical Advisory Committee"
        default return $publication
};

(:~
 : The landing page's heading: the TEI document's complete title, as
 : hsg-shell's pages:navigation-title shows it. For HAC that is "Advisory
 : Committee on Historical Diplomatic Documentation", not the short title
 : the page title and breadcrumb use.
 :)
declare function about:monograph-heading($publication as xs:string) as xs:string {
    let $titles := about:monograph-doc($publication)/tei:TEI/tei:teiHeader/tei:fileDesc/tei:titleStmt/tei:title
    return normalize-space(($titles[@type = 'complete'], $titles)[1])
};

(:~
 : Resolve a division by @xml:id -- the one lookup aboutapi:monograph-section's
 : 404 guard and about:current-section's template-side re-resolution must
 : agree on exactly. Returns however many elements actually match (0, 1, or
 : more); callers check count() themselves rather than this function
 : silencing a duplicate down to one candidate. HAC's meeting-notes
 : subchapter ids are inconsistently cased in the live data ('March-2025' vs
 : 'december-1996') -- exact string match only, no casing normalization.
 :)
declare function about:monograph-division($doc as document-node(), $sectionId as xs:string) as element(tei:div)* {
    $doc//tei:div[@xml:id = $sectionId]
};

(:~
 : Every division carrying an @xml:id, in document order -- the addressable
 : divisions, used to flatten chapters and their nested subchapters into one
 : reading sequence for prev/next. Not restricted by @type: HAC nests two
 : levels deep (the meeting-notes chapter's subchapters) while FAQ is one
 : flat level of sections.
 :)
declare function about:monograph-divisions($doc as document-node()) as element(tei:div)* {
    $doc//(tei:front | tei:body | tei:back)//tei:div[@xml:id]
};

(:~
 : Table of contents: top-level divisions as items, their own id-bearing
 : child divisions nested beneath (any depth -- in practice only HAC's
 : meeting-notes chapter > subchapter goes two levels; FAQ is flat). Reused
 : as both the TOC page's main content and the section page's sidebar
 : (marks $current), same reasoning as dh:monograph-toc.
 :)
declare function about:monograph-toc($context as map(*), $doc as document-node(), $route as xs:string, $current as xs:string?) as element(ul) {
    about:monograph-toc-level($context, $doc/tei:TEI/tei:text/(tei:front | tei:body | tei:back)/tei:div, $route, $current, "usa-sidenav")
};

(:~
 : Body of the TOC page (aboutapi:monograph-toc). HAC keeps the sidenav list
 : of links to its interior pages; the FAQ is a single flat list of
 : question/answer pairs, so it shows every answer in place as an accordion
 : instead of linking out to one page per question (OP#1416). Its interior
 : routes stay live regardless: search results and old links still target them.
 :)
declare function about:monograph-landing($context as map(*), $publication as xs:string) as element() {
    let $doc := about:monograph-doc($publication)
    return
        if ($publication = "faq") then
            about:faq-accordion($doc)
        else
            about:monograph-toc($context, $doc, $publication, ())
};

(:~
 : USWDS accordion (designsystem.digital.gov/components/accordion), one item
 : per FAQ division: the question is the button, the answer the collapsible
 : panel. Toggling is wired site-wide by uswds.min.js (uswds-blocks.html), so
 : the markup only has to follow the component's contract: a button whose
 : aria-controls names a panel, with the panel hidden unless its button reads
 : aria-expanded="true". Every item starts closed (OP#1563; the Figma design
 : opened the first).
 :
 : The answer is the division rendered by the same ODD mode the interior page
 : uses, minus the heading (now the button label) and the wrapping section's
 : id (the panel id, derived from it, takes over that job).
 :)
declare function about:faq-accordion($doc as document-node()) as element(div) {
    <div class="usa-accordion hsg-faq">
    {
        for $division in $doc/tei:TEI/tei:text/(tei:front | tei:body | tei:back)/tei:div[@xml:id]
        let $panelId := "faq-" || $division/@xml:id
        let $answer := page:transform($division, map { "mode": "monograph-section" })
        return (
            <h2 class="usa-accordion__heading">
                <button type="button" class="usa-accordion__button" aria-expanded="false" aria-controls="{$panelId}">
                    {normalize-space($division/tei:head[1])}
                </button>
            </h2>,
            <div id="{$panelId}" class="usa-accordion__content usa-prose" hidden="hidden">
                {$answer/descendant-or-self::section[1]/*[not(contains-token(@class, "tei-head"))]}
            </div>
        )
    }
    </div>
};

declare %private function about:monograph-toc-level($context as map(*), $divisions as element(tei:div)*, $route as xs:string, $current as xs:string?, $listClass as xs:string) as element(ul) {
    <ul class="{$listClass}">
    {
        for $division in $divisions[@xml:id]
        let $id := $division/@xml:id/string()
        let $children := $division/tei:div[@xml:id]
        return
            <li class="usa-sidenav__item">
                <a href="{$context?context-path}/about/{$route}/{$id}">
                {
                    if ($id = $current) then (attribute class {"usa-current"}, attribute aria-current {"page"}) else (),
                    normalize-space($division/tei:head[1])
                }
                </a>
                {if (exists($children)) then about:monograph-toc-level($context, $children, $route, $current, "usa-sidenav__sublist") else ()}
            </li>
    }
    </ul>
};

(:~
 : Previous/next division among about:monograph-divisions, in document
 : order -- flattens chapters and their nested subchapters into one reading
 : sequence.
 :)
declare function about:monograph-prev-next($doc as document-node(), $current as xs:string) as map(*) {
    let $divisions := about:monograph-divisions($doc)
    let $pos := index-of($divisions/@xml:id/string(), $current)[1]
    return map {
        "prev": if ($pos > 1) then $divisions[$pos - 1] else (),
        "next": if ($pos < count($divisions)) then $divisions[$pos + 1] else ()
    }
};

declare function about:monograph-toc-trail($context as map(*), $publication as xs:string) as map(*)+ {
    hsg:section-trail("about", (map { "label": about:monograph-title($publication), "href": "/about/" || $publication }))
};

(:~
 : Resolves the requesting publication/section from the request parameters
 : aboutapi:monograph-section threaded through vapi:html. Each of the
 : section page's independent [[ ]] interpolation sites (breadcrumb,
 : sidebar, content, pagination) calls this and re-resolves rather than
 : sharing state -- same reasoning as dh:current-section.
 :)
declare %private function about:current-section($context as map(*)) as map(*) {
    let $publication := $context?request?parameters?publication
    let $sectionId := $context?request?parameters?sectionId
    let $doc := about:monograph-doc($publication)
    let $division := about:monograph-division($doc, $sectionId)
    return map { "publication": $publication, "doc": $doc, "division": $division }
};

declare function about:monograph-section-trail($context as map(*)) as map(*)+ {
    let $s := about:current-section($context)
    let $parent-division := $s?division/parent::tei:div[@xml:id]
    let $trail := (
        map { "label": about:monograph-title($s?publication), "href": "/about/" || $s?publication },
        if (exists($parent-division)) then
            map { "label": normalize-space($parent-division/tei:head[1]), "href": "/about/" || $s?publication || "/" || $parent-division/@xml:id }
        else (),
        map { "label": normalize-space($s?division/tei:head[1]) }
    )
    return hsg:section-trail("about", $trail)
};

declare function about:monograph-section-sidebar($context as map(*)) as element(nav) {
    let $s := about:current-section($context)
    let $current := $s?division/@xml:id/string()
    return
        <nav aria-label="Side navigation" class="toc">
            <h2><pb-i18n key="document.contents">Contents</pb-i18n></h2>
            {
                (: chapter titles only, like a publication's Contents
                   (OP#1609): HAC's individual meeting notes are left to
                   the Meeting Notes page and prev/next; on one of them,
                   Meeting Notes is marked :)
                <ul class="usa-sidenav">
                {
                    for $division in $s?doc/tei:TEI/tei:text/(tei:front | tei:body | tei:back)/tei:div[@xml:id]
                    let $id := $division/@xml:id/string()
                    return
                        <li class="usa-sidenav__item">
                            <a href="{$context?context-path}/about/{$s?publication}/{$id}">
                            {
                                if ($id = $current) then (attribute class { "usa-current" }, attribute aria-current { "page" })
                                else if (exists($division//tei:div[@xml:id = $current])) then (attribute class { "usa-current" }, attribute aria-current { "true" })
                                else (),
                                normalize-space($division/tei:head[1])
                            }
                            </a>
                        </li>
                }
                </ul>
            }
        </nav>
};

(:~
 : Body of the requested division, rendered through the global ODD's
 : unmatched-mode fallback -- same technique as dh:monograph-section-content
 : (a plain-TEI div with no frus-* markers needs no dedicated ODD mode).
 : $division is passed to page:transform as-is, still attached to its
 : source document (see dh:monograph-section-content's own note on why a
 : detached copy silently breaks page:transform).
 :
 : A division that holds divisions with pages of their own shows a contents
 : list of them instead of their text, as in FRUS and the other TEI
 : publications (fh:section-content, dh:monograph-chapter-contents) and on
 : the reference site. HAC's Meeting Notes is the only one here: rendered
 : whole, its page held the text of every meeting since 1996, 6 MB that took
 : half a minute or more. Its introduction, a division without an id, is left
 : out, as there: it points to a list in the left sidebar.
 :)
declare function about:monograph-section-content($context as map(*)) as element()+ {
    let $s := about:current-section($context)
    let $division := $s?division
    let $children := $division/tei:div[@xml:id]
    return (
        <h1>{normalize-space($division/tei:head[1])}</h1>,
        if (empty($children)) then
            page:transform($division, map { "mode": "monograph-section" })
        else
            <nav class="hsg-monograph__chapter-contents" aria-labelledby="chapter-contents-heading">
                <h2 id="chapter-contents-heading">Contents</h2>
                <ul>
                {
                    for $child in $children
                    return
                        <li><a href="{$context?context-path}/about/{$s?publication}/{$child/@xml:id}">{normalize-space($child/tei:head[1])}</a></li>
                }
                </ul>
            </nav>
    )
};

declare function about:monograph-section-pagination($context as map(*)) as element(nav)? {
    let $s := about:current-section($context)
    let $nav := about:monograph-prev-next($s?doc, $s?division/@xml:id/string())
    return
        if (empty($nav?prev) and empty($nav?next)) then ()
        else
            <nav aria-label="Pagination" class="usa-pagination">
                <ul class="usa-pagination__list">
                {
                    if (exists($nav?prev)) then
                        <li class="usa-pagination__item usa-pagination__arrow">
                            <a href="{$context?context-path}/about/{$s?publication}/{$nav?prev/@xml:id}" class="usa-pagination__link usa-pagination__previous-page">
                                <pb-i18n key="odd.previous">Previous</pb-i18n>
                            </a>
                        </li>
                    else (),
                    if (exists($nav?next)) then
                        <li class="usa-pagination__item usa-pagination__arrow">
                            <a href="{$context?context-path}/about/{$s?publication}/{$nav?next/@xml:id}" class="usa-pagination__link usa-pagination__next-page">
                                <pb-i18n key="odd.next">Next</pb-i18n>
                            </a>
                        </li>
                    else ()
                }
                </ul>
            </nav>
};

(:~
 : #1156. Not actually static despite hsg-shell's publication-id "app": the
 : FRUS volumes released in the current or prior year, newest year first,
 : for templates/pages/about/recent-publications.html. Uses the same data
 : and logic as the Status of the Series page's "Published in" sections
 : (status:published-in in frus-status.xqm): a volume is listed under each
 : year in which it or one of its chapters was published, and the template
 : lists the chapters released that year under it with
 : status:chapter-releases. Within a year the volumes are alphabetical by
 : title, as hsg-shell listed them. One map per year that has releases:
 : "year" (string), "volumes" (maps of "id", "title" and "tei", the
 : volume's root element).
 :)
declare function about:recent-publications() as map(*)* {
    let $this-year := year-from-date(current-date())
    for $year in ($this-year, $this-year - 1) ! string(.)
    let $volumes := status:published-in($year)
    where exists($volumes)
    return map {
        "year": $year,
        "volumes":
            for $vol in $volumes
            let $id := $vol/@xml:id/string()
            (: the volume's titleStmt is xincluded (OP#1529) :)
            let $title := replace(hsg:publication-title($id), '^Foreign Relations of the United States,\s*', '')
            order by $title
            return map {
                "id": $id,
                "title": $title,
                "tei": $vol
            }
    }
};
