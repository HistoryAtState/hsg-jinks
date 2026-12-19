xquery version "3.1";

module namespace hsg="https://history.state.gov/ns/templates/hsg";

declare namespace tei="http://www.tei-c.org/ns/1.0";
declare namespace xi="http://www.w3.org/2001/XInclude";

import module namespace config="http://www.tei-c.org/tei-simple/config" at "../config.xqm";
import module namespace page="http://teipublisher.com/ns/templates/page" at "page.xqm";
import module namespace global="http://e-editiones.org/tei-publisher/odd-global" at "../odd-global.xqm";
import module namespace ext="http://history.state.gov/ns/frus/odd-ext" at "../frus-ext.xqm";

(:~
 : Build an absolute, externally-resolvable URL for a path relative to this
 : app's own root -- for content consumed outside any browser/page context
 : (OPDS feed ids and links, and anything else that must not emit a
 : root-relative href). Central home per PR #26 review: use this instead of
 : re-deriving scheme/host/port at the call site. Mirrors the technique of
 : modules/lib/api/iiif.xql's iiif:link (scheme + server-name + non-default
 : port + $config:context-path); that file is jinks-managed and so keeps its
 : own private copy rather than importing from here.
 :)
declare function hsg:absolute-url($relpath as xs:string) as xs:string {
    let $host := request:get-scheme() || "://" || request:get-server-name()
    let $port :=
        if (request:get-server-port() = (80, 443)) then
            ()
        else
            ":" || request:get-server-port()
    return
        string-join(($host, $port, replace($config:context-path || "/" || $relpath, "//", "/")))
};

(:~
 : Resolve one fragment of a header by name (titleStmt, publicationStmt,
 : seriesStmt): inline at the volume root's chapter/compilation level, but
 : xincluded from the volume's shared *_includes.xml at the volume-root
 : level (frus-unbound-alpha) -- so check for an inline child first. Plain
 : descendant steps like // don't see across an unexpanded xi:include; this
 : follows the specific include named by $name directly (doc() + id(), the
 : same pattern already used for footnotes in resources/odd/hsg-jinks.odd
 : and hsg:document-range below) rather than util:expand()ing the whole
 : header, which would also expand (and so attempt to resolve) teiHeader's
 : unrelated encodingDesc include -- a remote https:// URL -- for callers
 : that only want a title.
 :)
declare %private function hsg:resolve-include($header as element()?, $name as xs:string) as element()? {
    let $inline := $header/tei:fileDesc/*[local-name() = $name]
    return
        if (exists($inline)) then $inline
        else
            let $inc := $header//xi:include[@xpointer = $name]
            return
                if (not(exists($inc))) then ()
                else id($name, doc(util:collection-name($inc) || '/' || $inc/@href))
};

(:~
 : The full title of the publication a division belongs to, resolved from the
 : volume root document (whose titleStmt is xincluded from the shared
 : *_includes.xml; see hsg:resolve-include). Shared by
 : hsg:collection-trail and hsg:navigation-title, and public for
 : tags.xqm's resource listings (the direct titleStmt lookup #1101 used
 : misses the xincluded titleStmt of the v2 volume roots).
 :)
(:~
 : Whether every breadcrumb trail starts with Home. The one place that
 : decides it (OP#1437): dropping Home site-wide is flipping this.
 :)
declare variable $hsg:BREADCRUMB-HOME := true();

(:~
 : The root crumb of each site section, keyed by its first path step. A
 : section's trail starts with it (hsg:section-trail). Labels without an
 : i18n key render as plain text, as they always have.
 :)
declare variable $hsg:SECTION-CRUMBS := map {
    "about": map { "i18n": "breadcrumb.about", "label": "About" },
    "conferences": map { "i18n": "breadcrumb.conferences", "label": "Conferences" },
    "countries": map { "i18n": "breadcrumb.countries", "label": "Countries" },
    "departmenthistory": map { "i18n": "breadcrumb.departmenthistory", "label": "Department History" },
    "developer": map { "i18n": "breadcrumb.developer", "label": "Developer" },
    "education": map { "label": "Educational Resources" },
    "historicaldocuments": map { "i18n": "breadcrumb.historicaldocuments", "label": "Historical Documents" },
    "milestones": map { "i18n": "milestones.title", "label": "Milestones" },
    "more-resources": map { "i18n": "menu.resources", "label": "More Resources" },
    "open": map { "i18n": "breadcrumb.open", "label": "Open Government Initiative" },
    "search": map { "i18n": "search.search", "label": "Search" },
    "tags": map { "i18n": "breadcrumb.tags", "label": "Tags" }
};

(:~
 : One crumb: a label (text or nodes, e.g. a pb-i18n) and an optional href,
 : a path relative to the app root that hsg:breadcrumbs prefixes with the
 : context path. A "class" entry is copied onto the crumb's li.
 :)
declare function hsg:crumb($label as item()*, $href as xs:string?) as map(*) {
    map {
        "label": $label,
        "href": $href
    }
};

(:~
 : The app's English translations, for hsg:crumb-i18n.
 :)
declare variable $hsg:i18n := json-doc($config:app-root || "/resources/i18n/app/en.json");

(:~
 : The English string for an i18n key from the app's en.json, rendered on the
 : server so the page needs no client-side translation (OP#1522). Strings may
 : carry markup (the italic Foreign Relations), so the result is nodes.
 : $fallback is used when en.json has no such key.
 :)
declare function hsg:i18n($key as xs:string, $fallback as xs:string?) as node()* {
    let $value := fold-left(tokenize($key, '\.'), $hsg:i18n, function($map, $next) {
        if ($map instance of map(*)) then $map($next) else ()
    })
    return
        if ($value instance of xs:string) then
            if (contains($value, '<')) then parse-xml-fragment($value)/node() else text { $value }
        else
            text { $fallback }
};

(:~ hsg:i18n as plain text, for attribute values such as a placeholder. :)
declare function hsg:i18n-text($key as xs:string, $fallback as xs:string?) as xs:string {
    string-join(hsg:i18n($key, $fallback))
};

(:~
 : A crumb whose label is translated from an i18n key, with an English
 : fallback. A key the app translates becomes data-i18n, which pb-page
 : inserts as HTML, so the translation may carry markup (the italic Foreign
 : Relations; pb-i18n renders text only, tei-publisher-components#406).
 : data-i18n has no fallback, it shows a missing key as is, so any other key
 : stays pb-i18n, which shows the English label. The span carries the
 : English translation itself, so the page reads the same before the
 : script runs (and to clients that run none).
 :)
declare function hsg:crumb-i18n($key as xs:string, $label as xs:string?, $href as xs:string?) as map(*) {
    let $translation := fold-left(tokenize($key, '\.'), $hsg:i18n, function($maybe-translation-map, $next) {
        if (empty($maybe-translation-map)) then () else $maybe-translation-map?($next)
    })
    let $element :=
        if (empty($translation)) then
            <pb-i18n key="{$key}">{$label}</pb-i18n>
        else
            <span data-i18n="{$key}">{hsg:i18n($key, $label)}</span>
    return
        hsg:crumb($element, $href)
};

(:~
 : The trail of a page inside a site section: the section's root crumb
 : (from $hsg:SECTION-CRUMBS, linking to /$section), then $trail. The
 : section modules build their trails on this instead of each rendering
 : "Home, section, trail" themselves (OP#1437).
 :)
declare function hsg:section-trail($section as xs:string, $trail as map(*)*) as map(*)+ {
    let $root := $hsg:SECTION-CRUMBS($section)
    return (
        if (exists($root?i18n)) then
            hsg:crumb-i18n($root?i18n, $root?label, "/" || $section)
        else
            hsg:crumb($root?label, "/" || $section),
        $trail
    )
};

(:~
 : Render a breadcrumb trail: the one place breadcrumb markup is built
 : (OP#1437). Pages fill the layout's breadcrumb slot with this and only
 : supply their trail (hsg:crumb maps, below Home).
 :
 : - Home first, if $hsg:BREADCRUMB-HOME.
 : - Every crumb links to its href except the last, the current page,
 :   which gets aria-current="page" and no link, href or not.
 : - schema.org RDFa on every trail (OP#1334; reference parity with
 :   hsg-shell): the list is a BreadcrumbList, each crumb a
 :   ListItem/itemListElement, each link a WebPage/item.
 :)
declare function hsg:breadcrumbs($context as map(*), $trail as map(*)*) as element(li)? {
    let $crumbs := (
        if (not($hsg:BREADCRUMB-HOME)) then () else hsg:crumb-i18n("breadcrumb.home", "Home", "/"),
        $trail
    )
    return
        if (empty($trail)) then ()
        else
            <li>
                <nav aria-label="breadcrumb">
                    <ul typeof="BreadcrumbList" vocab="http://schema.org/">
                    {
                        for $crumb at $pos in $crumbs
                        let $current := $pos = count($crumbs)
                        return
                            <li typeof="ListItem" property="itemListElement">
                            {
                                $crumb?class ! attribute class { . },
                                if (not($current)) then () else
                                    attribute aria-current { "page" },
                                if ($current or empty($crumb?href)) then
                                    $crumb?label
                                else
                                    <a href="{$context?context-path}{$crumb?href}" typeof="WebPage" property="item">{$crumb?label}</a>
                            }
                            </li>
                    }
                    </ul>
                </nav>
            </li>
};

(:~
 : The document <title> for a page: "<page> - Office of the Historian", or
 : just the site name when no page title applies (OP#1333; reference parity
 : with hsg-shell, whose every page carried this pattern). Page templates
 : pass their own heading; hsg:frus-page-title derives one for the
 : doc-backed volume pages the layout defaults cover.
 :)
declare function hsg:page-title($page as xs:string?) as xs:string {
    string-join((normalize-space($page)[. ne ''], "Office of the Historian"), " - ")
};

(:~
 : Page-title text for a FRUS volume/division page: the section title
 : "Historical Documents", exactly as the reference system serves for every
 : volume, chapter and document page (verified against the mirror and
 : production). hsg-shell carries an unwired richer design (its
 : pages:generate-title tests expect "<head> - Historical Documents - ...");
 : if that is ever wanted here, this is the function to change. Empty for
 : non-FRUS doc-backed pages (conferences etc.), which declare their own
 : titles.
 :)
declare function hsg:frus-page-title($context as map(*)) as xs:string? {
    if (empty($context?doc) or empty(hsg:volume-title($context?doc?content)[. ne ''])) then ()
    else "Historical Documents"
};

declare function hsg:volume-title($doc as node()?) as xs:string? {
    if (empty($doc)) then ()
    else (
        let $publication := config:get-relpath($doc, $config:data-default) => tokenize("/") => head()
        return hsg:publication-title($publication)
    )
};

(:~
 : The same volume title resolved from the publication id alone, for pages
 : that render without a context document (the facsimile page, OP#1335,
 : whose only handle on the volume is the id threaded through
 : $context?facsimile).
 :)
declare function hsg:publication-title($publication as xs:string?) as xs:string? {
    let $path := $config:data-default || "/" || $publication || "/" || $publication || ".xml"
    return
    (: A well-formed id need not be a loaded volume (a search's volume-id
       filter, CI's 12-volume corpus): doc() on a missing volume raises
       FODC0002 on some eXist versions, so check first. :)
    if (empty($publication) or $publication = '' or not(doc-available($path))) then ()
    else
        let $volume := doc($path)
        let $titleStmt := hsg:resolve-include($volume//tei:teiHeader, 'titleStmt')
        return normalize-space(head($titleStmt/tei:title))
};

(:~
 : A volume's short title, built as hsg-shell's Volumes filter built it, from
 : the seriesStmt's sub-series, volume number and volume title, in that order,
 : joined with commas, with "Volume" and "Part" abbreviated ("1952–1954, Vol. IV, The
 : American Republics"). The complete title puts the volume number in
 : different places for different volumes; the parts don't. Empty when the
 : volume isn't loaded or has none of these titles.
 :)
declare function hsg:publication-short-title($publication as xs:string?) as xs:string? {
    let $path := $config:data-default || "/" || $publication || "/" || $publication || ".xml"
    return
    if (empty($publication) or $publication = '' or not(doc-available($path))) then ()
    else
        let $parts :=
            hsg:resolve-include(doc($path)//tei:teiHeader, 'seriesStmt')
            /tei:title[@type = ("sub-series", "volume-number", "volume")][normalize-space(.) ne ""]
        return
            if (empty($parts)) then ()
            else
                string-join($parts ! normalize-space(.), ", ")
                => replace("Volume ", "Vol. ")
                => replace("Part ", "Pt. ")
};

(:~
 : The volume-title heading rendered above the content of every interior
 : division page (chapter, document, section). Reference parity with
 : hsg-shell's pages:navigation-title, which puts this h2 on all
 : volume-interior pages.
 :)
declare function hsg:navigation-title($context as map(*)) as element(h2)? {
    let $title := hsg:volume-title($context?doc?content)
    return
        if (empty($title)) then () else
            <h2 class="hsg-navigation-title" id="navigation-title">{$title}</h2>
};

(:~
 : The volume's table of contents, as a USWDS side navigation (#1089).
 :
 : Shape (reference parity): front matter flat, then each compilation as a node
 : with its chapters nested beneath, then the back matter. Documents are never
 : listed. The print table of contents (front/toc.xml) is omitted.
 :
 : Rendered into the layout's `before` block, so it appears on the volume
 : landing and on the comp, chapter and document pages (and, via
 : hsg:facsimile-toc, the facsimile page): one TOC for the whole volume. Keep this
 : the only traversal.
 :)
declare function hsg:volume-toc($context as map(*)) {
    let $doc := $context?doc?content
    let $publication := ($doc//tei:bibl[@type='frus-volume-id'])[1]/string()
    return
    if (empty($doc)) then ()
    else if ($publication != '') then
        hsg:volume-toc-nav(
            $publication,
            ($doc//tei:bibl[@type='frus-division-id'])[1]/string(),
            ($doc//tei:bibl[@type='frus-division-type'])[1] = 'document',
            $context
        )
    else
        (: The volume root carries no typed bibl ids; it is {volume}/{volume}.xml
           in the data collection. Its landing page gets the same TOC, with no
           current entry, unless the volume is unpublished (OP#1337). :)
        let $path := tokenize(config:get-relpath($doc, $config:data-default), '/')
        return
            if (not(count($path) eq 2 and $path[2] eq $path[1] || '.xml' and hsg:volume-published($path[1]))) then ()
            else hsg:volume-toc-nav($path[1], (), false(), $context)
};

(:~
 : The same table of contents on the facsimile page (#1445), which has no
 : context document, only the publication id in $context?facsimile. No entry
 : is marked current: the reference's TOC never matches a page id either.
 :)
declare function hsg:facsimile-toc($context as map(*)) as element()* {
    let $publication := $context?facsimile?publication
    return
        if (empty($publication)) then () else
            hsg:volume-toc-nav($publication, (), false(), $context)
};

declare %private function hsg:volume-toc-nav(
    $publication as xs:string,
    $current as xs:string?,
    $current-is-document as xs:boolean,
    $context as map(*)
) as element()+ {
    let $volume := doc($config:data-default || "/" || $publication || "/" || $publication || ".xml")
    let $divisions := hsg:toc-divisions($publication)
    return (
        (: The headline above the panel (OP#1559), in the style of the other
           sidebar titles ("Ways to Explore"); it names the navigation. :)
        <h2 class="hsg-frus__sidebar-title" id="volume-toc-heading">Contents</h2>,
        <nav aria-labelledby="volume-toc-heading" class="toc">
            <ul class="usa-sidenav">
                {hsg:toc-entries($volume/tei:TEI, $divisions, $publication, $current, $current-is-document, $context)}
            </ul>
        </nav>
    )
};

(:~
 : Every division of a volume that the table of contents can list, keyed by id.
 :
 : Fetched in one collection scan rather than by resolving each xi:include in
 : turn: a volume has ~16 listable divisions but ~340 documents, and opening
 : every document only to discover it is a document cost ~4.8s per page against
 : ~95ms for this.
 :
 : Documents are excluded because they are never listed, and the print table of
 : contents by its subtype rather than by hardcoding front/toc.xml, so both
 : generalise to other volumes.
 :)
declare %private function hsg:toc-divisions($publication as xs:string) as map(*) {
    map:merge(
        (: Keep only listable divisions: those carrying a frus-division-type that
           is neither 'document' nor 'document-pending'. Excluding only
           'document' let a pending chapter's 71 document-pending includes leak
           into the table of contents as "Document 1..71" child entries. The
           empty-string guard also drops the volume root (and anything else with
           no frus-division-type), which carries no frus-division-id either and
           would give map:entry below an empty key -- exactly what the original
           '!= "document"' comparison excluded implicitly. :)
        for $division in collection($config:data-default || "/" || $publication)/tei:TEI
        let $division-type := normalize-space(head($division/tei:teiHeader//tei:bibl[@type='frus-division-type']))
        where $division-type != ''
            and not(starts-with($division-type, 'document'))
            and normalize-space(head($division//tei:bibl[@type='frus-division-subtype'])) != 'table-of-contents'
        return
            map:entry(head($division//tei:bibl[@type='frus-division-id'])/string(), $division)
    )
};

(:~
 : One level of the table of contents: the divisions a division includes.
 :
 : Walks the parent's xi:include order -- which is where document order comes
 : from -- and looks each @xpointer up in $divisions. Anything absent from the
 : map is a document (or the print TOC) and is skipped without opening it, so a
 : chapter's ~50 document includes cost 50 map lookups and no I/O.
 :
 : Recursion stops for the same reason: a chapter's includes are all documents,
 : so it yields no children. Volumes with several compilations, with none, or
 : with subchapters need no special casing -- though the loaded fixture has
 : exactly one compilation and cannot exercise those variants.
 :)
(:~
 : A division title for display (OP#1085): frus-unbound-alpha splits a
 : chapter/compilation title into a date-range title plus a descriptive
 : subtitle, which read as a run-on when merely concatenated. The reference
 : renders a line break between them (its tei-lb br) everywhere the title
 : appears as a block -- heading, TOCs, document list -- so this returns
 : (title, <br/>, subtitle) for the split case and the plain title otherwise.
 : Breadcrumbs, which cannot break lines, join with a space instead.
 :
 : normalize-space is load-bearing, not noise (PR #47 review): 1431 of the
 : 2714 titleStmt titles in the loaded corpus carry line wraps from TEI
 : source indentation, which would otherwise pass through into the emitted
 : markup and into exact-text assertions as raw newline-plus-indent runs.
 :)
declare %private function hsg:split-title($titles as element(tei:title)*) {
    if (count($titles) gt 1) then (
        head($titles) => normalize-space(),
        <br/>,
        tail($titles) => string-join(' ') => normalize-space()
    ) else (
        $titles => normalize-space()
    )
};

declare %private function hsg:toc-entries($division as element(tei:TEI)?, $divisions as map(*),
        $publication as xs:string, $current as xs:string?, $current-is-document as xs:boolean,
        $context as map(*)) {
    for $include in $division//tei:text//xi:include
    let $id := $include/@xpointer/string()
    where map:contains($divisions, $id)
    let $included := $divisions($id)
    (: A chapter/compilation title may be split across two title elements (a
       date range plus a descriptive subtitle, frus-unbound-alpha); show both
       with the reference's line break between them (OP#1085). :)
    let $title := hsg:split-title($included//tei:fileDesc//tei:titleStmt/tei:title)
    (: current when it is the page being viewed, or -- on a document page, where
       the document itself is not listed -- when it is the division including it :)
    let $is-current :=
        $id = $current or
        ($current-is-document and exists($included//tei:text//xi:include[@xpointer = $current]))
    (: An unpublished division ('chapter-pending', 'section-pending', ...) is
       listed but marked li.pending, exactly as the reference site lists a
       partially-published volume's pending chapters (OP#1337 review;
       frus1977-80v27 on the mirror). Fully anticipated volumes never get
       this far: their landing suppresses the TOC wholesale and their
       interior pages 404 on the volume-level gate in hsg-api.xql. :)
    let $is-pending := ends-with(normalize-space(head($included//tei:bibl[@type='frus-division-type'])), '-pending')
    (: Document range "(Documents N-M)" inside the entry's link, after its
       title, as hsg-shell's sidebar shows it, for divisions that contain
       documents. :)
    let $range-label := hsg:document-range-label(hsg:document-range($included))
    let $children := hsg:toc-entries($included, $divisions, $publication, $current, $current-is-document, $context)
    return
        <li>
        {
            attribute class {
                (
                    "usa-sidenav__item",
                    if (not($is-pending)) then () else 'pending'
                )
                => string-join(" ")
            },
            element a {
                attribute href {
                    $context?context-path || "/historicaldocuments/" || $publication || "/" || $id
                },
                if (not($is-current)) then () else (
                    attribute class {"usa-current"},
                    attribute aria-current {"page"}
                ),
                $title,
                if (empty($range-label)) then () else (
                    <span class="toc-range">{$range-label}</span>
                )
            }
        }
        {
            if (empty($children)) then () else
                <ul class="usa-sidenav__sublist">{$children}</ul>
        }
        </li>
};

(:~
 : List every volume in the Historical Documents section as linked list items.
 :
 : Scaffolding for the section landing (#1084): barebones navigation, nothing
 : more. There is one volume today.
 :
 : A volume is a child collection of the data root holding a TEI file named
 : after it (frus1981-88v05/frus1981-88v05.xml) -- the same shape
 : hsg:collection-trail() relies on -- so this discovers volumes rather
 : than listing them anywhere.
 :)
declare function hsg:volume-list($context as map(*)) {
    for $volume in xmldb:get-child-collections($config:data-default)
    let $path := $config:data-default || "/" || $volume || "/" || $volume || ".xml"
    where doc-available($path)
    (: titleStmt lives in a shared *_includes.xml, xincluded rather than
       duplicated inline (frus-unbound-alpha) -- see hsg:resolve-include. :)
    let $titleStmt := hsg:resolve-include(doc($path)//tei:teiHeader, 'titleStmt')
    let $title := normalize-space(head($titleStmt/tei:title))
    order by $title
    return
        <li>
            <a href="{$context?context-path}/historicaldocuments/{$volume}">{$title}</a>
        </li>
};

(:~
 : The administrations taxonomy (this app's data/administrations, OP#1214):
 : one category per administration slug, one catDesc per presidency. Its
 : xml:id is the target the FRUS volume headers' keywords scheme
 : "#frus-administration-coverage" point at, so the slugs here and the terms
 : in the volumes are one vocabulary.
 :)
declare %private function hsg:administrations() as element(tei:taxonomy)? {
    doc($config:app-root || "/data/administrations/administrations.xml")
        //tei:taxonomy[@xml:id = 'frus-administration-coverage']
};

declare function hsg:administration($admin-id as xs:string) as element(tei:category)? {
    hsg:administrations()/tei:category[@xml:id = $admin-id]
};

(:~
 : The recent administrations of the Administrations panel, with the panel's
 : short labels, newest last. Kept here because the taxonomy has neither the
 : short labels nor a notion of "recent" (OP#1475).
 :)
declare variable $hsg:recent-administrations := (
    ["kennedy", "Kennedy Administration"],
    ["johnson", "Johnson Administration"],
    ["nixon-ford", "Nixon-Ford Administrations"],
    ["carter", "Carter Administration"],
    ["reagan", "Reagan Administration"],
    ["bush-ghw", "G.H.W. Bush Administration"],
    ["clinton", "Clinton Administration"],
    ["bush-gw", "G.W. Bush Administration"]
);

(:~
 : The "Explore" panel of the Historical Documents sidebar (OP#1467; named
 : and placed per OP#1602): an intro, the recent administrations under a
 : sub-label, a link to all of them, as on the reference's Administrations
 : panel. Shown on the administration pages and About FRUS only. An
 : administration missing from the taxonomy has no page and is left out.
 :)
declare function hsg:administrations-panel($context as map(*)) as element(nav) {
    <nav class="hsg-frus__administrations" aria-labelledby="hsg-explore-heading">
        <h2 class="usa-in-page-nav__heading" id="hsg-explore-heading">Explore</h2>
        <p>Browse official documents from the <em>Foreign Relations of the United States</em> series.</p>
        <h3 class="usa-in-page-nav__heading">Recent Administrations</h3>
        <ul class="usa-in-page-nav__list">
        {
            for $admin in $hsg:recent-administrations
            where exists(hsg:administration($admin?1))
            return
                <li class="usa-in-page-nav__item usa-in-page-nav__item--primary">
                    <a href="{$context?context-path}/historicaldocuments/{$admin?1}">{$admin?2}</a>
                </li>
        }
            <li class="usa-in-page-nav__item usa-in-page-nav__item--primary">
                <a href="{$context?context-path}/historicaldocuments">All Administrations</a>
            </li>
        </ul>
    </nav>
};

(:~
 : Every volume root TEI classified under the given administration.
 :
 : Membership lives in each volume's own header (keywords scheme
 : "#frus-administration-coverage"), so this walks the volume collections the
 : same way hsg:volume-list does rather than querying a registry; there is no
 : bibliography collection in the v2 data.
 :)
declare %private function hsg:volumes-in-administration($admin-id as xs:string) as element(tei:TEI)* {
    for $volume in xmldb:get-child-collections($config:data-default)
    let $path := $config:data-default || "/" || $volume || "/" || $volume || ".xml"
    where doc-available($path)
    let $root := doc($path)/tei:TEI
    where $root/tei:teiHeader//tei:keywords[@scheme = '#frus-administration-coverage']/tei:term = $admin-id
    return $root
};

(:~
 : The section landing's administration grid: one card per presidency, in the
 : taxonomy's chronological order, reference parity with hsg-shell's
 : pages/historicaldocuments/index.xml thumbnails. A catDesc without a
 : portrait ptr (pre-truman, the nixon-ford combined heading entry) is not a
 : card. Both Nixon and Ford link to the shared nixon-ford page, and the two
 : Cleveland terms stay separate, matching the slugs the volume headers use.
 :)
declare function hsg:administration-cards($context as map(*)) {
    let $cards := hsg:administration-cards-oldest-first($context)
    return if (hsg:administrations-newest-first($context)) then reverse($cards) else $cards
};

(: One card per presidency, so Nixon and Ford, one category, swap too. :)
declare %private function hsg:administration-cards-oldest-first($context as map(*)) as element(li)* {
    for $category in hsg:administrations()/tei:category
    for $presidency in $category/tei:catDesc[tei:ptr[@type = 'portrait']]
    let $name := normalize-space($presidency/tei:term)
    let $short-name := replace($name, ' Administration$', '')
    let $dates := normalize-space($presidency/tei:date[@type = 'coverage'])
    return
        <li class="usa-card hsg-admin-card">
            <div class="usa-card__container">
                <div class="usa-card__media">
                    <div class="usa-card__img">
                        <img src="{$presidency/tei:ptr[@type = 'portrait']/@target}"
                            alt="{$short-name}" loading="lazy"/>
                    </div>
                </div>
                <div class="usa-card__header">
                    <h2 class="usa-card__heading">
                        <a href="{$context?context-path}/historicaldocuments/{$category/@xml:id}">{$short-name}</a>
                    </h2>
                    <p class="hsg-admin-card__type">Administration</p>
                </div>
                <div class="usa-card__body">
                    <span class="usa-tag usa-tag--big">{$dates}</span>
                </div>
            </div>
        </li>
};

(:~
 : Whether the landing page lists the administrations newest first
 : (?sort-by=newest, OP#1626); oldest first by default, as the
 : reference site lists them.
 :)
declare function hsg:administrations-newest-first($context as map(*)) as xs:boolean {
    $context?request?parameters?sort-by = 'newest'
};

(:~
 : The current order of the administration cards and the link that
 : switches it, after "browse volume titles by administration": "(oldest
 : first). (Sort by newest first)", or the reverse.
 :)
declare function hsg:administrations-sort-link($context as map(*)) as node()* {
    let $newest := hsg:administrations-newest-first($context)
    return (
        text { "(" || (if ($newest) then "newest" else "oldest") || " first). (" },
        if ($newest) then
            <a href="?sort-by=oldest" class="hsg-admin-sort">Sort by oldest first</a>
        else
            <a href="?sort-by=newest" class="hsg-admin-sort">Sort by newest first</a>,
        text { ")" }
    )
};

(:~
 : Administration page heading, reference parity with hsg-shell's
 : frus:administration-name: "Ronald Reagan Administration (1981-1989)" with
 : the term-of-office dates, not the coverage dates the landing cards show.
 : nixon-ford uses its combined catDesc; a category without a term date
 : (pre-truman) falls back to its coverage date.
 :)
declare function hsg:administration-heading($context as map(*)) as xs:string {
    let $category := hsg:administration($context?administration-id)
    let $head := ($category/tei:catDesc[@n = 'combined'], $category/tei:catDesc)[1]
    let $date := ($head/tei:date[@type = 'term'], $head/tei:date[@type = 'coverage'])[1]
    return normalize-space($head/tei:term) || " (" || normalize-space($date) || ")"
};

(:~
 : The administrations whose volumes predate administration-organized
 : sub-series (the series was organized by year for 1861-1951 and
 : triennially for 1952-1963), reference parity with the closed list in
 : hsg-shell's fh:administration-listing-note. Their pages carry an
 : explanatory note; administration-organized pages carry none (hsg-shell
 : has that branch commented out, and the reference site renders nothing).
 :)
declare %private variable $hsg:pre-administration-subseries-admins := (
    "lincoln", "johnson-a", "grant", "hayes", "garfield", "arthur",
    "cleveland-22", "harrison", "cleveland-24", "mckinley", "roosevelt-t",
    "taft", "wilson", "harding", "coolidge", "hoover", "roosevelt-fd",
    "truman", "kennedy"
);

(:~
 : The FRUS production tracks, reference parity with the
 : frus-production-tracks taxonomy in hsg-shell's code table
 : (frus repo, shared/frus-production.xml). frus-tei carries no code
 : table, and the vocabulary is closed and stable (three fixed categories),
 : so the ids and display labels live here. Order is the taxonomy's, which
 : fixes the order of the per-track headings on administration pages.
 :)
declare %private variable $hsg:production-tracks := (
    map { "id": "regular", "label": "Regular" },
    map { "id": "accelerated", "label": "Accelerated" },
    map { "id": "retrospective", "label": "Retrospective" }
);

(:~
 : The production track under which a volume covers the given
 : administration. The volume's #frus-administration-coverage terms carry
 : xml:ids, and its #frus-production-priority terms point back at them, so a
 : retrospective volume spanning several administrations can be Regular for
 : one and Retrospective for another. Most volumes point via @corresp; a few
 : v2 headers use @ana for the same relation (e.g. frus1977-80v27), so both
 : are accepted.
 :)
declare %private function hsg:production-track($root as element(tei:TEI), $admin-id as xs:string) as xs:string? {
    let $admin-terms := $root/tei:teiHeader//tei:keywords[@scheme = '#frus-administration-coverage']
        /tei:term[. = $admin-id]
    let $refs := $admin-terms/@xml:id ! ("#" || .)
    let $tracks := $root/tei:teiHeader//tei:keywords[@scheme = '#frus-production-priority']
        /tei:term[(@corresp, @ana) = $refs]
    return ($tracks ! string(.))[1]
};

(:~
 : The production tracks in use among an administration's volumes, in order
 : of first appearance with the volumes sorted by id. That matches what the
 : reference site's group-info sentence shows (hsg-shell's order-by there
 : compares against an attribute that does not exist on categories, so its
 : groups keep first-appearance order), while the per-track headings below
 : use the taxonomy order instead, same as the reference.
 :)
declare %private function hsg:tracks-in-use($roots as element(tei:TEI)*, $admin-id as xs:string) as xs:string* {
    let $per-volume :=
        for $root in $roots
        order by $root/@xml:id
        return hsg:production-track($root, $admin-id)
    return distinct-values($per-volume)
};

(:~
 : The explanatory note on pages of administrations that predate
 : administration-organized sub-series, reference parity with hsg-shell's
 : fh:administration-listing-note and the pre-administration-based-subseries
 : paragraph in its administrations.xml.
 :)
declare function hsg:administration-listing-note($context as map(*)) as element(p)? {
    if (not($context?administration-id = $hsg:pre-administration-subseries-admins)) then ()
    else
        <p id="pre-administration-based-subseries-note">
            <strong>Note:</strong> The volumes listed
            below contain at least one document from the period of this presidential
            administration; {hsg:administration-search-link($context)}. The <em>Foreign
            Relations</em> series was organized by year for the volumes covering
            1861–1951, triennially for 1952–1963, and by presidential administration
            for 1964 onward—with some exceptions.</p>
};

(:~
 : "view and search within the available documents", a search scoped to the
 : president's term of office, reference parity with hsg-shell's
 : fh:admin-search-href. Term dates come from the travels data package's
 : presidents register; the taxonomy position + 14 maps an administration to
 : its president's ordinal, which is sound for every administration that
 : gets the note (one category per president up to kennedy; the combined
 : nixon-ford category sits after them and never renders it).
 :)
declare %private function hsg:administration-search-link($context as map(*)) as element(a) {
    let $ordinal := index-of(
            hsg:administrations()/tei:category/@xml:id/string(),
            $context?administration-id
        ) + 14
    let $president := doc("/db/apps/travels/presidents/presidents.xml")//president[@n = $ordinal]
    return
        <a href="{$context?context-path}/search?within=documents&amp;start-date={$president/took-office-date}&amp;end-date={$president/left-office-date}&amp;sort=date-asc"
            >view and search within the available documents</a>
};

(:~
 : "Volumes are grouped into X and Y categories." with in-page links, shown
 : only when more than one production track is in use, reference parity with
 : hsg-shell's fh:group-info including its list punctuation (Oxford comma
 : from three items up).
 :)
declare function hsg:administration-group-info($context as map(*)) as element(p)? {
    let $admin-id := $context?administration-id
    let $tracks := hsg:tracks-in-use(hsg:volumes-in-administration($admin-id), $admin-id)
    return
        if ($admin-id eq 'pre-truman' or count($tracks) le 1) then ()
        else
            <p>Volumes are grouped into {
                for $track at $n in $tracks
                return (
                    <a href="#{$track}-volumes">{
                        $hsg:production-tracks[?id = $track]?label
                    }</a>,
                    if ($n eq count($tracks)) then ()
                    else
                        concat(
                            if (count($tracks) le 2) then () else ', ',
                            if ($n ne count($tracks) - 1) then () else ' and '
                        )
                )
            } categories.</p>
};

(:~
 : The volumes of one administration, reference parity with hsg-shell's
 : administrations.xml rendering chain: when several production tracks are
 : in use (nixon-ford, kennedy, ...), an h2 per track ("Regular volumes",
 : anchor {track}-volumes) in taxonomy order, each holding the track's
 : volumes grouped by sub-series; otherwise the sub-series groups alone. A
 : sub-series group is an h3 ("Foreign Relations of the United States,
 : 1981-1988") over a list of volumes with availability notices, ordered by
 : the sub-series' @n. pre-truman instead gets the reference's flat
 : chronological list of complete titles (frus:volumes-pre-truman); its
 : volumes predate administration-based sub-series, so sub-series grouping
 : would just repeat each title.
 :)
declare function hsg:administration-volumes($context as map(*)) {
    let $admin-id := $context?administration-id
    let $roots := hsg:volumes-in-administration($admin-id)
    return
        if (empty($roots)) then
            <p class="hsg-admin__empty">No volumes for this administration are available in this
                instance's data set.</p>
        else if ($admin-id = 'pre-truman') then
            <ol class="hsg-admin__volumes">
                {
                    for $root in $roots
                    let $title := normalize-space((hsg:resolve-include($root/tei:teiHeader, 'titleStmt')/tei:title)[1])
                    order by $root/@xml:id
                    return hsg:admin-volume-item($context, $root, $title)
                }
            </ol>
        else if (count(hsg:tracks-in-use($roots, $admin-id)) gt 1) then
            for $track in $hsg:production-tracks
            let $track-roots := $roots[hsg:production-track(., $admin-id) = $track?id]
            where exists($track-roots)
            return (
                <h2 id="{$track?id}-volumes" class="hsg-admin__track">{$track?label} volumes</h2>,
                hsg:sub-series-groups($context, $track-roots)
            )
        else
            hsg:sub-series-groups($context, $roots)
};

(:~
 : Sub-series groups over a set of volume roots: an h3 per sub-series in
 : sub-series order (@n), each over its volumes ordered by id, reference
 : parity with hsg-shell's fh:volumes-by-group / fh:volumes-by-administration
 : (including the "Other" fallback label for a volume without series titles).
 :)
declare %private function hsg:sub-series-groups($context as map(*), $roots as element(tei:TEI)*) {
    for $root in $roots
    let $seriesStmt := hsg:resolve-include($root/tei:teiHeader, 'seriesStmt')
    let $group := normalize-space(string-join((
            $seriesStmt/tei:title[@type = 'series'],
            $seriesStmt/tei:title[@type = 'sub-series']
        )[. != ''], ", "))
    group by $group
    order by ($seriesStmt/tei:title[@type = 'sub-series']/@n/string())[1]
    return (
        <h3 class="hsg-admin__sub-series">{($group[. != ''], 'Other')[1]}</h3>,
        <ul class="hsg-admin__volumes">
            {
                for $vol-root in $root
                let $volStmt := hsg:resolve-include($vol-root/tei:teiHeader, 'seriesStmt')
                let $label := normalize-space(string-join((
                        $volStmt/tei:title[@type = 'volume-number'],
                        $volStmt/tei:title[@type = 'volume']
                    )[. != ''], ", "))
                let $label := if ($label != '') then
                        $label
                    else
                        normalize-space(($volStmt/tei:title[@type = 'sub-series'])[1])
                order by $vol-root/@xml:id
                return hsg:admin-volume-item($context, $vol-root, $label)
            }
        </ul>
    )
};

declare %private function hsg:admin-volume-item($context as map(*), $root as element(tei:TEI), $label as xs:string) {
    <li>
        <a href="{$context?context-path}/historicaldocuments/{$root/@xml:id}">{$label}</a>
        {" "}
        <span class="hsg-status-notice">{hsg:volume-availability($root)}</span>
    </li>
};

(:~
 : Availability notice per volume, reference parity with hsg-shell's
 : fh:volume-availability-summary: published volumes list their formats, any
 : other revisionDesc status is shown humanized ("(Being Cleared)"). Full
 : text means the volume has a body collection; the v2 corpus also carries
 : root-only volumes without one.
 :)
declare %private function hsg:volume-availability($root as element(tei:TEI)) as xs:string {
    let $status := $root/tei:teiHeader//tei:revisionDesc/@status/string()
    return
        if ($status = 'published') then
            let $formats := (
                "Full Text"[xmldb:collection-available(util:collection-name($root) || "/body")],
                "Ebook"[$root/tei:teiHeader//tei:relatedItem[@type = 'epub']],
                "PDF"[$root/tei:teiHeader//tei:relatedItem[@type = 'pdf']]
            )
            return
                if (exists($formats)) then
                    "(Published and available in " || string-join($formats, ", ") || ")"
                else
                    "(Published)"
        else
            "(" || hsg:production-stage-label($status) || ")"
};

(:~
 : Display label of a revisionDesc status ("being-researched" → "Being
 : Researched"). Matches the terms of the frus-production-stages taxonomy
 : in hsg-shell's code table, which frus-tei does not carry.
 :)
declare function hsg:production-stage-label($status as xs:string) as xs:string {
    string-join(
        for $word in tokenize(translate($status, '-', ' '), '\s+')
        return upper-case(substring($word, 1, 1)) || substring($word, 2),
        " ")
};

(:~
 : Trail of a FRUS volume page: Historical Documents > volume title. The
 : volume title is the current crumb only on the volume landing page; on
 : any interior page it links back there and the division itself is the
 : current crumb, on a line of its own (.breadcrumb-current, #1082):
 : "Document <n>" for a document, otherwise the division's own title (the
 : reference site labels every interior page this way). Empty without a
 : context document, so the layout default renders no breadcrumb then.
 :)
declare function hsg:collection-trail($context as map(*)) as map(*)* {
    if (empty($context?doc)) then ()
    else
        let $content := $context?doc?content
        let $components := config:get-relpath($content, $config:data-default) => tokenize("/")
        let $publication := $components[1]
        let $is-landing := count($components) = 2
        let $volume-title := hsg:volume-title($content)
        return hsg:section-trail("historicaldocuments", (
            hsg:crumb($volume-title, if ($is-landing) then () else "/historicaldocuments/" || $publication),
            if ($is-landing) then ()
            else map:merge((hsg:crumb(hsg:division-crumb-label($content), ()), map { "class": "breadcrumb-current" }))
        ))
};

(:~
 : Label of a FRUS division's own crumb: "Document <n>" for a numbered
 : document (see hsg:document-number), otherwise the division's title
 : (chapters, compilations, front and back matter, unnumbered documents).
 : See hsg:split-title: the title may be split into a date range and a
 : subtitle; a breadcrumb cannot break lines, so join with a space, as the
 : reference breadcrumb does.
 :)
declare %private function hsg:division-crumb-label($content as node()) as xs:string {
    let $number := hsg:document-number($content)
    return
        if (($content//tei:bibl[@type = 'frus-division-type'])[1] = 'document' and exists($number)) then
            "Document " || $number
        else
            $content//tei:titleStmt/tei:title => string-join(' ') => normalize-space()
};

(:~
 : The data the volume landing page's markup (templates/pages/volume/
 : landing.html) is built from: the volume root, its id, title, revisionDesc
 : status and "published" flag, and its titleStmt and publicationStmt,
 : resolved once. None without a volume.
 :)
declare function hsg:volume-landing($context as map(*)) as map(*)? {
    let $doc := $context?doc?content
    return
    if (not(exists($doc))) then ()
    else
        (: titleStmt/publicationStmt are xincluded from the volume's shared
           *_includes.xml; see hsg:resolve-include. :)
        let $header := $doc//tei:teiHeader
        let $titleStmt := hsg:resolve-include($header, 'titleStmt')
        let $status := string(($header//tei:revisionDesc/@status)[1])
        return map {
            "doc": $doc,
            "status": $status,
            "published": $status = ("published", "partially-published"),
            "id": config:get-relpath($doc, $config:data-default) => tokenize("/") => head(),
            "title": normalize-space(($titleStmt/tei:title)[1]),
            "titleStmt": $titleStmt,
            "publicationStmt": hsg:resolve-include($header, 'publicationStmt')
        }
};

(:~
 : The volume's cover image in its square frame, if it has one. Reference
 : parity with hsg-shell (fh:cover-uri): the URL is built from the volume id
 : rather than read from notesStmt's own @target -- matches the data in
 : practice, and is what the reference site does. Gated on the *volume-scoped* jpg relatedItem's
 : existence (@corresp = "#" || the volume id, as fh:exists-cover-image
 : does; see hsg:volume-ways-to-explore on why the bare @type is not
 : enough), not the constructed URL's reachability, so a volume with no
 : cover renders no <img>, same as hsg-shell.
 :)
declare function hsg:volume-cover($doc as node(), $volume-id as xs:string, $title as xs:string) as element(div)? {
    if (empty($doc//tei:notesStmt/tei:relatedItem[@type = 'jpg'][@corresp = '#' || $volume-id])) then (
        (: No cover image available :)
    ) else (
        <div class="hsg-frus__cover-frame">
            <img class="hsg-frus__cover"
                src="https://static.history.state.gov/frus/{$volume-id}/covers/{$volume-id}.jpg"
                alt="Book Cover of {$title}"/>
        </div>
    )
};

(:~
 : Editor / General Editor rows of the metadata list. Reference parity with
 : hsg-shell: titleStmt/editor[@role='primary'] labeled "Editor:"
 : ("Editors:" if more than one), editor[@role='general'] labeled "General
 : Editor:", one dd per name. Takes the titleStmt hsg:volume-landing
 : resolved.
 :)
declare function hsg:volume-editors($titleStmt as element(tei:titleStmt)?) {
    let $primary := $titleStmt/tei:editor[@role = 'primary']
    let $general := $titleStmt/tei:editor[@role = 'general']
    return (
        if (empty($primary)) then () else (
            <dt>{if (count($primary) gt 1) then 'Editors:' else 'Editor:'}</dt>,
            hsg:render-volume-editor($primary)
        ),
        if (empty($general)) then () else (
            <dt>General Editor:</dt>,
            hsg:render-volume-editor($general)
        )
    )
};

declare %private function hsg:render-volume-editor($editors as element(tei:editor)*) as element(dd)* {
    $editors ! <dd>{string(.)}</dd>
};

(:~
 : Publisher (with its place) and publication year rows of the metadata
 : list. Reference parity with hsg-shell: publicationStmt/publisher,
 : /pubPlace, /date[@type='publication-date'] -- not the content-date range,
 : which hsg-shell doesn't show here either.
 :)
declare function hsg:volume-published-info($publicationStmt as element(tei:publicationStmt)?) {
    let $publisher := normalize-space($publicationStmt/tei:publisher)
    let $place := normalize-space($publicationStmt/tei:pubPlace)
    let $year := normalize-space($publicationStmt/tei:date[@type = 'publication-date'])
    return (
        if ($publisher eq '' and $place eq '') then () else (
            <dt>Publisher:</dt>,
            <dd class="hsg-frus__publisher">{
                string-join(($publisher, $place)[. ne ''], ', ')
            }</dd>
        ),
        if ($year eq '') then () else (
            <dt>Publication year:</dt>,
            <dd class="hsg-frus__pubdate">{$year}</dd>
        )
    )
};

(:~
 : The "Open" call to action: the volume's first published division, in
 : document order, so the front matter's first section (About the Series,
 : the preface) when the volume has one. Supplementary divisions, a press
 : release, errata, About the Digital Edition, are passed by
 : (ext:supplementary-division, OP#1625). None for a volume with no
 : published content, which also has no table of contents.
 :)
declare function hsg:volume-open-link($context as map(*)) as element(a)? {
    let $doc := $context?doc?content
    let $publication := config:get-relpath($doc, $config:data-default) => tokenize("/") => head()
    let $divisions := hsg:toc-divisions($publication)
    let $text := $doc/tei:TEI/tei:text
    let $openable := $text//xi:include
        [map:contains($divisions, string(@xpointer))]
        [not(ends-with(normalize-space(($divisions(string(@xpointer))//tei:bibl[@type = 'frus-division-type'])[1]), '-pending'))]
    let $target := (
        $openable[not(ext:supplementary-division($divisions(string(@xpointer))))],
        $openable
    )[1]/@xpointer/string()
    return
        if (empty($target) or not(hsg:volume-published($publication))) then ()
        else
            <a class="usa-button hsg-frus__open" href="{$context?context-path}/historicaldocuments/{$publication}/{$target}">Open</a>
};

declare %private function hsg:volume-published($publication as xs:string) as xs:boolean {
    doc($config:data-default || "/" || $publication || "/" || $publication || ".xml")
        //tei:revisionDesc/@status = ("published", "partially-published")
};

(:~
 : A document division's printed number, or the empty sequence: its
 : frus-division-n (frus-tei), else frus-document-number. Chapters carry
 : a frus-division-n too, so callers check the division type first.
 :)
declare function hsg:document-number($division as node()?) as xs:string? {
    let $bibls := $division//tei:bibl[@type = ('frus-division-n', 'frus-document-number')]
    let $numbers := $bibls ! normalize-space(.)
    return head($numbers[. ne ''])
};

(:~
 : The first and last document numbers under a division's own xi:include
 : tree, for a TOC entry's "(Documents N-M)" suffix. Reference parity with
 : hsg-shell, which read this off a @n attribute the unbound data model
 : doesn't have -- hsg:document-number is the equivalent here.
 :
 : Opens only the first and last leaf document at each level, not every one
 : -- the same performance discipline as hsg:toc-divisions.
 :)
declare %private function hsg:document-range($division as element(tei:TEI)?) as xs:string* {
    let $includes := $division//tei:text//xi:include
    return
        if (empty($includes)) then ()
        else (
            hsg:leading-document-number($includes[1], true()),
            hsg:leading-document-number($includes[last()], false())
        )
};

declare %private function hsg:leading-document-number($include as element(xi:include), $want-first as xs:boolean) as xs:string? {
    let $root := root(id($include/@xpointer, doc(util:collection-name($include) || '/' || $include/@href)))
    let $type := ($root//tei:bibl[@type = 'frus-division-type'])[1]/string()
    return
        (: Documents, published ('document') or not ('document-pending'). An
           unpublished document carries no document number, so fall back to
           the number encoded in its division id ("d148" -> "148"). This is what
           lets a pending chapter (France) still show "(Documents 148-214)",
           reference parity with hsg-shell. :)
        if (starts-with($type, 'document')) then
            let $num := hsg:document-number($root)
            return
                if (exists($num)) then $num
                else tokenize(replace(normalize-space(($root//tei:bibl[@type = 'frus-division-id'])[1]), '^d', ''), '-')[1]
        else
            let $inner := $root//tei:text//xi:include
            return
                if (empty($inner)) then ()
                else if ($want-first) then hsg:leading-document-number($inner[1], true())
                else hsg:leading-document-number($inner[last()], false())
};

declare %private function hsg:document-range-label($range as xs:string*) as xs:string? {
    hsg:document-range-text($range) ! (' (' || . || ')')
};

declare %private function hsg:document-range-text($range as xs:string*) as xs:string? {
    if (count($range) != 2 or $range[1] = '' or $range[2] = '') then ()
    else if ($range[1] = $range[2]) then 'Document ' || $range[1]
    else 'Documents ' || $range[1] || '–' || $range[2]
};

(:~
 : The volume landing page's ways to explore: search within the volume and
 : ebook downloads as outline buttons (Figma node 4298-66234, OP#1478).
 : templates/pages/volume/landing.html puts them in the volume's card,
 : beneath the Open button, at every width, so on phones they come right
 : after the cover rather than after the whole table of contents; the card
 : needs no "Ways to Explore" heading. The search lands on the documents
 : results filtered to this volume.
 :
 : Each ebook link is independently gated on its own relatedItem's
 : existence (fh:exists-epub/-mobi/-pdf in hsg-shell), so a volume missing
 : one format just omits that link rather than erroring.
 :)
declare function hsg:volume-ways-to-explore($context as map(*)) {
    let $doc := $context?doc?content
    return
    if (not(exists($doc))) then ()
    else
        let $volume-id := config:get-relpath($doc, $config:data-default) => tokenize("/") => head()
        (: Volume-scoped items only. A volume's notesStmt also carries a
           relatedItem per *associated file* -- frus1958-60v05mSupp, a
           microfiche supplement, has 562 type="pdf" entries, one per
           document -- and those are told apart from the volume's own
           download solely by @corresp pointing at the volume id. Reference
           parity with hsg-shell's fh:exists-pdf / fh:exists-epub / etc.,
           which all gate on @corresp eq "#" || $vol-id for this reason.
           Without the gate the ebook links below select all 562 and die
           with a cardinality error. :)
        let $related := $doc//tei:notesStmt/tei:relatedItem[@corresp = '#' || $volume-id]
        let $downloads := (
            hsg:ebook-link($related, 'epub', 'EPUB'),
            hsg:ebook-link($related, 'mobi', 'Mobi'),
            hsg:ebook-link($related, 'pdf', 'PDF')
        )
        return
            <div class="hsg-frus__ways-to-explore">
                <div class="hsg-frus__explore-item">
                    <label class="hsg-frus__label" for="frus-search-q">
                        <pb-i18n key="historicaldocuments.searchInsideVolume">Search inside this volume</pb-i18n>
                    </label>
                    <form action="{$context?context-path}/search" method="GET" class="usa-search usa-search--small" role="search">
                        <input id="frus-search-q" class="usa-input" name="q" type="search"/>
                        <button class="usa-button" type="submit">
                            <img src="{$context?context-path}/resources/images/usa-icons-bg/search--white.svg" class="usa-search__submit-icon" alt="Search"/>
                        </button>
                        <input name="within" type="hidden" value="documents"/>
                        <input name="volume-id" type="hidden" value="{$volume-id}"/>
                    </form>
                </div>
                {
                    if (empty($downloads)) then ()
                    else
                        <div class="hsg-frus__explore-item">
                            <h3 class="hsg-frus__label" id="frus-downloads">
                                <pb-i18n key="historicaldocuments.downloadHeading">Download</pb-i18n>
                            </h3>
                            <ul class="hsg-frus__downloads" aria-labelledby="frus-downloads">{$downloads}</ul>
                        </div>
                }
            </div>
};

declare function hsg:ebook-link($related as element()*, $type as xs:string, $label as xs:string) as element(li)? {
    (: [1]: callers pass the volume-scoped relatedItems, so one per type is
       expected; take the first regardless rather than let stray duplicate
       encoding turn a download link into a 500. :)
    let $item := ($related[@type = $type])[1]
    return
    if (not(exists($item))) then ()
    else
        let $href := ($item//tei:ref/@target/string())[1]
        let $bytes := ($item//tei:measure/@quantity)[1] ! xs:integer(.)
        let $size := hsg:bytes-to-readable($bytes)
        return
            <li>
                <a class="usa-button usa-button--outline hsg-frus__download" href="{$href}" title="{$label} ({$size})">
                    <span class="hsg-frus__download-icon" aria-hidden="true"></span>
                    <span class="hsg-frus__download-label">{$label}</span>
                    <span class="usa-sr-only"> ({$size})</span>
                </a>
            </li>
};

(:~
 : Format a byte count the way hsg-shell's app:bytes-to-readable does:
 : over 1,000,000 bytes as N.NNmb, over 1,000 as Nkb. Used for the ebook
 : download sizes in the "Ways to Explore" panel.
 :)
declare %private function hsg:bytes-to-readable($bytes as xs:integer?) as xs:string {
    if (empty($bytes)) then 'unknown'
    else if ($bytes gt 1000000) then (round($bytes div 10000) div 100) || 'mb'
    else if ($bytes gt 1000) then round($bytes div 1000) || 'kb'
    else $bytes || ' bytes'
};

(:~
 : Right-hand sidebar of interior division pages: the Persons and the
 : Abbreviations &amp; Terms the division references, each a sidebar panel of
 : its own, labeled with the register's name, which links to the register
 : page.
 :
 : The markup is what the USWDS script generates, written out server-side
 : and without the parts that tie it to the script: no "usa-in-page-nav"
 : root (the script would append a list built from the page's headings) and
 : no link class (the script cancels clicks on those links and scrolls to
 : their fragment instead). The component styles still apply.
 :
 : Reference parity with hsg-shell's fh:facets/fh:view-persons/fh:view-gloss.
 : hsg-shell collected the persName/@corresp and gloss/@target mentions in
 : the text; frus-tei lists each person or term a division mentions once, in
 : its header: profileDesc/textClass/keywords whose @scheme ends with
 : "persons" or "terms", one term/@ref ("frus:{vol}/persons#p_X") each.
 :)
declare function hsg:division-asides($context as map(*)) {
    let $doc := $context?doc?content
    return
    if (not(exists($doc))) then ()
    else
        let $type := normalize-space(($doc//tei:bibl[@type='frus-division-type'])[1])
        let $subtype := normalize-space(($doc//tei:bibl[@type='frus-division-subtype'])[1])
        (: fh:facets parity: no persons/terms panels on container listings
           (compilation, chapter) or the index. :)
        let $show-registers := not($type = 'compilation' or starts-with($type, 'chapter') or $subtype = 'index')
        let $publication := config:get-relpath($doc, $config:data-default) => tokenize("/") => head()
        let $keywords := root($doc)//tei:teiHeader/tei:profileDesc/tei:textClass/tei:keywords
        return
            if (not($show-registers)) then ()
            else (
                hsg:register-list($context, $publication,
                    'historicaldocuments.persons', 'Persons', 'persons',
                    $keywords[ends-with(@scheme, 'persons')]/tei:term),
                hsg:register-list($context, $publication,
                    'historicaldocuments.terms', 'Abbreviations &amp; Terms', 'terms',
                    $keywords[ends-with(@scheme, 'terms')]/tei:term)
            )
};

(:~
 : One register panel (Persons or Abbreviations &amp; Terms): every person or
 : term the division's header lists, resolved against the volume's register
 : and rendered as a link to its entry on the register page, with the
 : entry's description as a USWDS tooltip -- fh:get-persons/fh:get-gloss
 : parity, including the name-sorted order and the hide-if-empty behaviour
 : (a division with no references gets no list).
 :
 : A @ref is "{register URI}#{entry id}". The volume's XML catalog maps the
 : register URI to its file (frus:{vol}/persons to front/persons.xml), and
 : the entry is the element with that xml:id: a standOff listPerson/person
 : (persName, note) or a list item (term, gloss). References the register
 : does not resolve are left out.
 :)
declare %private function hsg:register-list($context as map(*), $publication as xs:string,
        $key as xs:string, $label as xs:string, $page as xs:string,
        $terms as element(tei:term)*) {
    let $volume := $context?context-path || "/historicaldocuments/" || $publication || "/"
    let $registers :=
        for $term in $terms
        group by $register-uri := substring-before($term/@ref, '#')
        return map {
            "doc": hsg:catalog-resolve($publication, $register-uri),
            "refs": distinct-values($term/@ref)
        }
    (: The register's page is its file's: front/persons.xml in most volumes,
       but frus1873p1v1 lists its persons as correspondents. :)
    let $href := $volume || head((
        $registers?doc//tei:bibl[@type = 'frus-division-id'][normalize-space()] ! normalize-space(),
        $page
    ))
    let $entries :=
        for $r in $registers
        let $register := $r?doc
        for $ref in $r?refs
        let $id := substring-after($ref, '#')
        let $entry := $register/id($id)
        where exists($entry)
        let $display := normalize-space(($entry/(tei:persName | tei:term))[1])
        let $description := normalize-space(($entry/(tei:note | tei:gloss))[1])
        order by $display
        return
            <li class="usa-in-page-nav__item">{
                if ($description) then
                    <a href="{$href}#{$id}" class="usa-tooltip" data-position="top"
                        title="{$description}">{$display}</a>
                else
                    <a href="{$href}#{$id}">{$display}</a>
            }</li>
    let $heading-id := "hsg-register-" || $page || "-heading"
    return
        if (empty($entries)) then ()
        else
            <nav class="usa-in-page-nav__nav hsg-frus__registers" aria-labelledby="{$heading-id}">
                <h2 class="usa-in-page-nav__heading" id="{$heading-id}">
                    <a href="{$href}"><pb-i18n key="{$key}">{$label}</pb-i18n></a>
                </h2>
                <ul class="usa-in-page-nav__list hsg-frus__register-list">{$entries}</ul>
            </nav>
};

(:~
 : The document a frus: URI names in a volume's XML catalog
 : ({vol}/{vol}_catalog.xml, uri entries relative to the catalog). Empty if
 : the catalog has no such entry.
 :)
declare %private function hsg:catalog-resolve($publication as xs:string, $uri as xs:string) as document-node()? {
    let $volume := $config:data-default || "/" || $publication
    let $target := doc($volume || "/" || $publication || "_catalog.xml")
        //*:uri[@name = $uri][1]/@uri
    return
        if (empty($target)) then ()
        else doc($volume || "/" || $target)
};

(:~
 : The data a division listing page's markup (templates/pages/volume/
 : division-listing.html) is built from: the division, its volume id, title
 : and type, the ?start=N offset and child count for the pagination (#1079),
 : and the children on the current page with their division types, in
 : document order. None without a division.
 :)
declare function hsg:division-listing($context as map(*)) as map(*)? {
    let $doc := $context?doc?content
    return
    if (not(exists($doc))) then ()
    else
        let $includes := $doc//tei:text//xi:include
        let $start := max((1, xs:integer((page:parameter($context, "start", 1)[. castable as xs:integer], 1)[1])))
        return map {
            "doc": $doc,
            "publication": ($doc//tei:bibl[@type='frus-volume-id'])[1]/string(),
            (: Line break between date-range title and subtitle, reference
               parity (OP#1085). :)
            "title": hsg:split-title($doc//tei:teiHeader//tei:titleStmt/tei:title),
            "type": normalize-space(($doc//tei:bibl[@type='frus-division-type'])[1]),
            "start": $start,
            "total": count($includes),
            (: Only the current page's targets are opened. :)
            "entries":
                for $inc in subsequence($includes, $start, $hsg:listing-page-size)
                let $target := doc(util:collection-name($inc) || '/' || $inc/@href)/tei:TEI
                return map {
                    "target": $target,
                    "type": normalize-space(($target//tei:bibl[@type='frus-division-type'])[1])
                }
        }
};

declare variable $hsg:listing-page-size := 30;

(:~
 : A division's own notes, below its title: inline notes in its text (the
 : "will be published once all documents have been cleared" notice of a
 : pending chapter) and the footnote its heading points to, where the data
 : carries the note's text.
 :)
declare function hsg:division-notes($doc as node(), $publication as xs:string, $context as map(*)) as element(div)? {
    let $text := $doc//tei:text
    let $anchors := $text//tei:head//tei:anchor/@xml:id ! ('#' || .)
    let $notes := (
        $text//tei:note[not(ancestor::tei:note)],
        $doc//tei:standOff//tei:note[@corresp = $anchors]
    )
    return
        if (empty($notes)) then ()
        else
            <div class="hsg-frus__division-notes">
            {
                for $note in $notes
                return <p>{
                    (: the id a pointer to this footnote names ("frus:VOL/ch1#ch1-f1") :)
                    substring-after($note/@corresp, "#")[. != ""] ! attribute id { . },
                    hsg:note-content($note/node(), $publication, $context)
                }</p>
            }
            </div>
};

(:~
 : A division's own introductory text, between its title and its list of
 : children, with the footnotes it points to, as hsg-shell showed it (the
 : editors' note opening frus1914Supp ch37). Its heading is the
 : page's title and its footnote is among hsg:division-notes, and its
 : includes are the listing, so neither is repeated here. Only on the
 : listing's first page.
 :)
declare function hsg:division-intro($doc as node(), $start as xs:integer) as element(div)? {
    let $tei := $doc/descendant-or-self::tei:TEI[1]
    let $div := $tei/tei:text/tei:body/tei:div
    let $prose := $div/*[not(self::tei:head or self::tei:pb or self::xi:include or self::tei:note)]
    let $in-head := $div/tei:head//tei:anchor/@xml:id ! ("#" || .)
    let $notes := global:footnotes($tei)[not(@corresp = $in-head)]
    return
        if ($start gt 1 or empty($prose)) then ()
        else
            <div class="hsg-frus__division-intro">
            {
                page:transform($prose, map { "mode": "document-view" }),
                if (empty($notes)) then ()
                else (
                    <hr class="footnotes-divider"/>,
                    <ol class="footnotes">{ page:transform($notes, map { "mode": "document-view" }) }</ol>
                )
            }
            </div>
};

(:~ A note's text with its references kept as links into the volume. :)
declare %private function hsg:note-content($nodes as node()*, $publication as xs:string, $context as map(*)) as node()* {
    for $node in $nodes
    return
        typeswitch ($node)
            case element(tei:ref) return
                let $target := string($node/@target)
                return
                    <a href="{
                        if (starts-with($target, 'frus:')) then $context?context-path || '/historicaldocuments/' || global:frus-path(substring($target, 6))
                        else if (starts-with($target, '#')) then $context?context-path || '/historicaldocuments/' || $publication || '/' || substring($target, 2)
                        else $target
                    }">{
                        hsg:note-content($node/node(), $publication, $context)
                    }</a>
            case element(tei:p) return hsg:note-content($node/node(), $publication, $context)
            case element() return hsg:note-content($node/node(), $publication, $context)
            case text() return text { replace($node, '\s+', ' ') }
            default return ()
};

(:~
 : USWDS pagination for a listing of $total entries shown $hsg:listing-page-size
 : at a time, the current page being the one holding entry $start. None for
 : a listing that fits one page.
 :)
declare function hsg:listing-pagination($context as map(*), $start as xs:integer, $total as xs:integer) as element(nav)? {
    let $size := $hsg:listing-page-size
    let $last := xs:integer(ceiling($total div $size))
    let $current := xs:integer(ceiling($start div $size))
    return
        if ($last le 1) then ()
        else
            <nav aria-label="Pagination" class="usa-pagination hsg-frus__pagination">
                <ul class="usa-pagination__list">
                {
                    hsg:pagination-arrow($context, if ($current le 1) then () else ($current - 2) * $size + 1, 'previous'),
                    for $item in hsg:page-window($current, $last)
                    return
                        if ($item instance of xs:string) then
                            <li class="usa-pagination__item usa-pagination__overflow" aria-label="ellipsis indicating non-visible pages"><span>{$item}</span></li>
                        else
                            <li class="usa-pagination__item usa-pagination__page-no">
                                <a href="?start={($item - 1) * $size + 1}" class="usa-pagination__button{if ($item eq $current) then ' usa-current' else ''}" aria-label="Page {$item}">
                                {if ($item ne $current) then () else attribute aria-current {'page'}}
                                {$item}
                                </a>
                            </li>,
                    hsg:pagination-arrow($context, if ($current ge $last) then () else $current * $size + 1, 'next')
                }
                </ul>
            </nav>
};

(:~
 : The Previous or Next link. Without a $start (first or last page) it is
 : hidden but keeps its space, so the page buttons stay put (USWDS
 : pagination: "Hide the Previous link on the first page of the set").
 :)
declare %private function hsg:pagination-arrow($context as map(*), $start as xs:integer?, $direction as xs:string) as element(li) {
    let $previous := $direction eq 'previous'
    let $icon :=
        <svg class="usa-icon" aria-hidden="true" focusable="false" role="img">
            <use href="{$context?context-path}/resources/images/sprite.svg#{if ($previous) then 'navigate_before' else 'navigate_next'}"/>
        </svg>
    let $label := <span class="usa-pagination__link-text">{if ($previous) then 'Previous' else 'Next'}</span>
    let $content := if ($previous) then ($icon, $label) else ($label, $icon)
    return
        if (empty($start)) then
            <li class="usa-pagination__item usa-pagination__arrow hsg-pagination__placeholder" aria-hidden="true">
                <span class="usa-pagination__link usa-pagination__{$direction}-page">{$content}</span>
            </li>
        else
            <li class="usa-pagination__item usa-pagination__arrow">
                <a href="?start={$start}" class="usa-pagination__link usa-pagination__{$direction}-page" aria-label="{if ($previous) then 'Previous' else 'Next'} page">
                    {$content}
                </a>
            </li>
};

(:~
 : The page numbers to show, with "…" standing for a skipped run: USWDS's
 : pagination pattern, which always keeps the first and last page and holds
 : the whole control to at most seven slots however many pages there are.
 : Shared with the search results (search.xqm).
 :)
declare function hsg:page-window($current as xs:integer, $last as xs:integer) as item()* {
    if ($last le 7) then
        1 to $last
    else if ($current le 4) then
        (1 to 5, "&#8230;", $last)
    else if ($current ge $last - 3) then
        (1, "&#8230;", ($last - 4) to $last)
    else
        (1, "&#8230;", ($current - 1) to ($current + 1), "&#8230;", $last)
};

(:~ One document card in a listing, laid out as on the reference site:
 : number-prefixed title link, the dateline as written ("Moscow, August 30,
 : 1986, 1719Z"), right-aligned, then the summary where there is one and the
 : source note, with its italics and links. An unpublished
 : ('document-pending') document is shown muted, still linked to its
 : placeholder page, with its placeholder note below the title, as on the
 : reference site (OP#1549). :)
declare function hsg:doclist-document($target as element(tei:TEI), $publication as xs:string,
        $type as xs:string, $context as map(*)) {
    let $number := hsg:document-number($target)
    let $id := normalize-space(($target//tei:bibl[@type='frus-division-id'])[1])
    (: A line break in the head ("No. 381<lb/>The Ambassador...") reads as
       a space in the one-line listing title, not as nothing (OP#1633). :)
    let $firstHead := ($target//tei:text/tei:body//tei:head)[1]
    (: Two paths, joined: as one step, //(text()[...] | tei:lb), eXist
       returns the nodes of a stored head out of document order. :)
    let $head := normalize-space(string-join(
        ($firstHead//text()[not(ancestor::tei:note)] | $firstHead//tei:lb) ! (if (. instance of element()) then " " else string(.))
    ))
    let $pending := ends-with($type, '-pending')
    (: A head that does not begin with its number ("72. Telegram...",
       "No. 381 The Ambassador...") gets it in square brackets, as on the
       reference site; a pending document with no head gets a label. :)
    let $bare := replace($head, '^No\.\s*', '')
    let $numbered := empty($number) or (starts-with($bare, $number)
        and not(matches(substring($bare, string-length($number) + 1), '^[0-9A-Za-z]')))
    let $title :=
        if ($head = '') then 'Document ' || $number
        else if ($numbered or $pending) then $head
        else '[' || $number || '] ' || $head
    let $dateline := normalize-space(($target//tei:text/tei:body//tei:opener/tei:dateline)[1])
    let $summary := normalize-space(($target//tei:standOff//tei:note[@type='summary'])[1])
    (: The source note is in standOff, or inline in the body after the head.
       A pending document has none: its only note is the placeholder, which
       the data types as its source note and is shown as the placeholder
       below, so it is not repeated as a source note. :)
    let $source := if ($pending) then () else (
        $target//tei:standOff//tei:note[@type='source'],
        $target//tei:text/tei:body//tei:note[@type='source'][@rend='inline']
    )[normalize-space()][1]
    let $placeholder :=
        if (not($pending)) then ()
        else $target//tei:text/tei:body//tei:note[@rend = 'inline'][not(ancestor::tei:note)]
    return
        <li class="hsg-frus__doc-entry{if ($pending) then ' pending' else ''}">
            <h2 class="hsg-frus__doc-title">
                {
                    if ($id = '') then
                        <span>{$title}</span>
                    else
                        <a href="{$context?context-path}/historicaldocuments/{$publication}/{$id}">{$title}</a>
                }
            </h2>
            {
                for $note in $placeholder
                return <p class="hsg-frus__doc-placeholder">{hsg:note-content($note/node(), $publication, $context)}</p>
            }
            {if ($dateline eq '') then () else <p class="hsg-frus__doc-dateline">{$dateline}</p>}
            {if ($summary eq '') then () else <p class="hsg-frus__doc-summary">{$summary}</p>}
            {
                (: Through the ODD, for its italics and links; a div, as a
                   standOff note's text is one or more paragraphs. :)
                if (empty($source)) then ()
                else <div class="hsg-frus__doc-source">{page:transform($source/node(), map { "mode": "document-view" })}</div>
            }
        </li>
};

(:~ A child division (a compilation's chapters, a chapter's subchapters): a
 : titled link with its document range, muted when unpublished. :)
declare function hsg:doclist-division($target as element(tei:TEI), $publication as xs:string,
        $type as xs:string, $context as map(*)) {
    let $id := normalize-space(($target//tei:bibl[@type='frus-division-id'])[1])
    (: Line break between date-range title and subtitle, reference parity
       (OP#1085). :)
    let $title := hsg:split-title($target//tei:teiHeader//tei:titleStmt/tei:title)
    let $range := hsg:document-range-text(hsg:document-range($target))
    let $pending := ends-with($type, '-pending')
    return
        <li class="hsg-frus__doc-entry hsg-frus__division-entry{if ($pending) then ' pending' else ''}">
            <h2 class="hsg-frus__doc-title">
                <a href="{$context?context-path}/historicaldocuments/{$publication}/{$id}">{$title}</a>
            </h2>
            {if (empty($range)) then () else <p class="hsg-frus__doc-range">{$range}</p>}
        </li>
};

(:~
 : Previous / next navigation for a division page, built from the document's own
 : relatedItem prev/next targets (relative file paths in notesStmt). Reference
 : parity with hsg-shell's reading order, which descends into and ascends out of
 : the volume tree (a chapter's "next" is its first document; a document's
 : "next" is the following document, or the next chapter at a boundary).
 :)
declare %private function hsg:prev-next-targets($context as map(*)) as map(*) {
    let $doc := $context?doc?content
    return
    if (not(exists($doc))) then map {}
    else
        let $base := util:collection-name(root($doc))
        let $type := normalize-space(($doc//tei:bibl[@type='frus-division-type'])[1])
        let $notesStmt := $doc//tei:notesStmt
        (: A chapter's "previous" is its parent compilation -- one level up, e.g.
           back to "Western Europe" -- not the previous chapter's last document
           (which for a pending chapter would be an unnumbered "Document"). Its
           "next" is its first document. Reference parity with hsg-shell, where
           both Canada and FRG point back to the compilation. Documents keep the
           encoded prev/next reading order. :)
        let $prevTarget :=
            if (starts-with($type, 'chapter')) then
                ($notesStmt/tei:relatedItem[@type='parent']/@target)[1]
            else
                ($notesStmt/tei:relatedItem[@type='prev']/@target)[1]
        return map {
            "prev": hsg:nav-target($base, $prevTarget, 'prev'),
            "next": hsg:nav-target($base, ($notesStmt/tei:relatedItem[@type='next']/@target)[1], 'next')
        }
};

(:~
 : The head metadata for a doc-backed page (OP#629): a meta description
 : derived entirely from the teiHeader (no ODD cycle), and link rel prev/
 : next mirroring the on-page pager (Google ignores the link relations
 : nowadays but other engines still read them). Non-FRUS doc pages and
 : pages without a description-worthy header emit nothing rather than
 : boilerplate; the reference site's static "history.state.gov 3.0 shell"
 : description is deliberately not copied.
 :)
declare function hsg:head-meta($context as map(*)) as element()* {
    if (not(exists($context?doc))) then ()
    else
        let $doc := $context?doc?content
        let $division-type := normalize-space(($doc//tei:bibl[@type='frus-division-type'])[1])
        let $volume-title := hsg:volume-title($doc)
        let $division-title := normalize-space(string-join($doc//tei:fileDesc/tei:titleStmt/tei:title, ' '))
        let $description :=
            if ($division-type = 'document') then
                let $num := hsg:document-number($doc)
                return string-join((
                    $division-title[. ne ''],
                    "Document " || $num || " of " || $volume-title,
                    "Office of the Historian"), " &#8212; ")
            else if ($division-type ne '' and $volume-title[. ne '']) then
                string-join(($division-title[. ne ''], $volume-title,
                    "Office of the Historian"), " &#8212; ")
            else if (empty($volume-title[. ne ''])) then ()
            else $volume-title || " &#8212; Foreign Relations of the United States, Office of the Historian, U.S. Department of State"
        let $targets := hsg:prev-next-targets($context)
        return (
            $description[. ne ''] ! <meta name="description" content="{.}"/>,
            $targets?prev ! <link rel="prev" href="{$context?context-path}/historicaldocuments/{?publication}/{?id}"/>,
            $targets?next ! <link rel="next" href="{$context?context-path}/historicaldocuments/{?publication}/{?id}"/>
        )
};

declare function hsg:prev-next($context as map(*)) {
    let $doc := $context?doc?content
    return
    if (not(exists($doc))) then ()
    else
        let $targets := hsg:prev-next-targets($context)
        let $href := function($t) { $context?context-path || "/historicaldocuments/" || $t?publication || "/" || $t?id }
        return
            hsg:pager(
                $targets?prev ! map { "href": $href(.), "label": ?label },
                $targets?next ! map { "href": $href(.), "label": ?label },
                "Document navigation")
};

(:~
 : The previous / next pager every publication uses (FRUS documents and
 : chapters, About, Department History, Conferences, Milestones, FRUS
 : History, people by name and by year): the destination's title with an
 : arrow, flush left and right, below a rule that sets it apart from the
 : content. An empty side keeps its place, so "Next" stays on the right.
 :
 : @param $prev map { "href", "label" } of the previous page, or empty
 : @param $next the same for the next page
 : @param $aria-label names the nav landmark, e.g. "Section navigation"
 :)
declare function hsg:pager($prev as map(*)?, $next as map(*)?, $aria-label as xs:string) as element(nav)? {
    if (empty($prev) and empty($next)) then ()
    else
        <nav class="hsg-frus__pager" aria-label="{$aria-label}">
            {
                if (exists($prev)) then
                    <a class="hsg-frus__pager-link hsg-frus__pager-prev" rel="prev" href="{$prev?href}">
                        <span class="hsg-frus__pager-arrow" aria-hidden="true">&#8592;</span>
                        <span class="hsg-frus__pager-label">{$prev?label}</span>
                    </a>
                else <span class="hsg-frus__pager-link hsg-frus__pager-empty"/>
            }
            {
                if (exists($next)) then
                    <a class="hsg-frus__pager-link hsg-frus__pager-next" rel="next" href="{$next?href}">
                        <span class="hsg-frus__pager-label">{$next?label}</span>
                        <span class="hsg-frus__pager-arrow" aria-hidden="true">&#8594;</span>
                    </a>
                else <span class="hsg-frus__pager-link hsg-frus__pager-empty"/>
            }
        </nav>
};

(:~
 : A division's heading as plain text for a link label: notes (footnote text)
 : left out, line breaks as spaces.
 :)
declare function hsg:head-label($head as element()?) as xs:string {
    normalize-space(string-join(
        for $n in $head/descendant::node()[not(ancestor-or-self::tei:note)]
        return
            if ($n instance of text()) then string($n)
            else if ($n/self::tei:lb) then " "
            else (),
        ""))
};

(:~
 : The deep-zoom facsimile viewer of the facsimile page (OP#1335): a
 : pb-facsimile subscribed to the "transcription" channel its emit-on-load
 : pb-facs-link trigger emits on; the image server base is the shared
 : $global:iiif-image-api. Control set mirrors the reference viewer's
 : OpenSeadragon options (hsg-shell app.js: navigator shown, zoom controls,
 : no sequence buttons).
 :)
declare %private function hsg:facsimile-viewer() as element() {
    <pb-facsimile subscribe="transcription"
        base-uri="{$global:iiif-image-api}"
        default-zoom-level="0"
        show-navigation-control="show-navigation-control"
        show-navigator="show-navigator"
        show-home-control="show-home-control"
        show-full-page-control="show-full-page-control"/>
};

(:~
 : Main content of the facsimile page (OP#1335), at
 : /historicaldocuments/{volume}/{page break id}, where each "[Page N]"
 : link in a document resolves (hsg-shell served it at pg_{n}). Driven by the $context?facsimile map assembled in
 : hsgapi:view-facsimile: a visually hidden pb-facs-link with emit-on-load
 : pushes the single page scan into the viewer when the page loads, the
 : noscript fallback shows the static medium PNG like the reference page
 : did, and the pager steps through the volume's facsimile sequence
 : (pg315 &#8592; pg316 &#8594; pg317).
 :)
(:~
 : Navigation title for the facsimile page: the same quiet volume-title
 : h2 hsg:navigation-title puts on interior division pages, resolved from
 : the publication id in $context?facsimile because this page has no context
 : document (see hsgapi:view-facsimile).
 :)
declare function hsg:facsimile-title($context as map(*)) as element(h2)? {
    let $title := hsg:publication-title($context?facsimile?publication)
    return
        if (empty($title)) then () else (
            <h2 class="hsg-navigation-title" id="navigation-title">{$title}</h2>
        )
};

(:~
 : Trail of the facsimile page (reference parity: Historical
 : Documents > volume title > Page N), resolved from $context?facsimile
 : because this page has no context document.
 :)
declare function hsg:facsimile-trail($context as map(*)) as map(*)* {
    let $facs := $context?facsimile
    return
        if (empty($facs)) then ()
        else
            hsg:section-trail("historicaldocuments", (
                hsg:crumb(hsg:publication-title($facs?publication), "/historicaldocuments/" || $facs?publication),
                hsg:crumb("Page " || $facs?n, ())
            ))
};

(:~
 : "Show Documents on this Page" panel in the facsimile page's aside
 : (hsg-shell side:docs-on-page parity, OP#1335): links to every document
 : whose printed text appears on the page, computed in
 : hsgapi:docs-on-page and threaded through $context?facsimile?docs.
 : Deliberate deviation from the reference: hsg-shell rendered the panel
 : shell with an empty list on pages without documents (front matter);
 : like the register panels, this one is dropped entirely instead.
 :)
declare function hsg:facsimile-docs($context as map(*)) {
    if (empty($context?facsimile?docs) or array:size($context?facsimile?docs) = 0) then (
        (: No documents to display :)
    ) else (
        <div class="hsg-panel hsg-frus__docs-on-page">
            <h2 class="hsg-sidebar-title">
                <pb-i18n key="historicaldocuments.docs-on-page">Show Documents on this Page</pb-i18n>
            </h2>
            <ul class="hsg-list-group">
            {
                let $publication := $context?facsimile?publication
                let $path := $context?context-path
                for $doc in $context?facsimile?docs?*
                return
                    <li>
                        <a href="{$path}/historicaldocuments/{$publication}/{$doc?id}">{$doc?label}</a>
                    </li>
            }
            </ul>
        </div>
    )
};

declare function hsg:facsimile-page($context as map(*)) {
    let $facs := $context?facsimile
    return
        if (empty($facs)) then ()
        else
            <section class="hsg-frus__facsimile-page">
                <pb-facs-link class="hsg-frus__facsimile-trigger" facs="{$facs?image}" order="1"
                    emit="transcription" subscribe="transcription"
                    emit-on-load="emit-on-load">Page {$facs?n}</pb-facs-link>
                {hsg:facsimile-viewer()}
                {
                    if (empty($facs?png)) then () else (
                        <noscript>
                            <img class="hsg-frus__facsimile-static" src="{$facs?png}"
                                alt="Scan of page {$facs?n}"/>
                        </noscript>
                    )
                }
                {
                    if (empty($facs?prev) and empty($facs?next)) then () else (
                        <nav class="hsg-frus__pager" aria-label="Page navigation">
                            {
                                if (empty($facs?prev)) then (
                                    <span class="hsg-frus__pager-link hsg-frus__pager-empty"/>

                                ) else (
                                    <a class="hsg-frus__pager-link hsg-frus__pager-prev" rel="prev"
                                        href="{$context?context-path}/historicaldocuments/{$facs?publication}/{$facs?prev}">
                                        <span class="hsg-frus__pager-arrow" aria-hidden="true">&#8592;</span>
                                        <span class="hsg-frus__pager-label">Page {$facs?prev-n}</span>
                                    </a>
                                )
                            }
                            {
                                if (empty($facs?next)) then (
                                    <span class="hsg-frus__pager-link hsg-frus__pager-empty"/>
                                ) else (
                                    <a class="hsg-frus__pager-link hsg-frus__pager-next" rel="next"
                                        href="{$context?context-path}/historicaldocuments/{$facs?publication}/{$facs?next}">
                                        <span class="hsg-frus__pager-label">Page {$facs?next-n}</span>
                                        <span class="hsg-frus__pager-arrow" aria-hidden="true">&#8594;</span>
                                    </a>
                                )
                            }
                        </nav>
                    )
                }
            </section>
};

(:~ Resolve one relatedItem target (a file path relative to the current
 : division's own file) to the linked division's id, publication and a short
 : label. The data's prev/next chain runs through attachments, which have no
 : page of their own (hsg:is-attachment), so an attachment target is passed
 : by, following its own relatedItem of the same $direction ('prev' or
 : 'next') until a division with a page: d297's next is d297-a1, then
 : d297-a1-a1, then ch18, which is the pager's Next. :)
declare %private function hsg:nav-target($base as xs:string, $rel as xs:string?, $direction as xs:string) as map(*)? {
    hsg:nav-target($base, $rel, $direction, 200)
};

(:~ hsg:nav-target with a bound on the attachments passed by, in case the
 : chain loops. :)
declare %private function hsg:nav-target($base as xs:string, $rel as xs:string?, $direction as xs:string,
        $hops as xs:integer) as map(*)? {
    if (empty($rel) or normalize-space($rel) = '' or $hops le 0) then ()
    else
        let $path := hsg:resolve-relative($base, $rel)
        let $target := doc($path)/tei:TEI
        return
            if (not(exists($target))) then ()
            else if (hsg:is-attachment($target)) then
                hsg:nav-target(util:collection-name($target),
                    ($target//tei:notesStmt/tei:relatedItem[@type = $direction]/@target)[1], $direction, $hops - 1)
            else
                let $id := normalize-space(($target//tei:bibl[@type='frus-division-id'])[1])
                let $type := normalize-space(($target//tei:bibl[@type='frus-division-type'])[1])
                let $publication := normalize-space(($target//tei:bibl[@type='frus-volume-id'])[1])
                let $label :=
                    if (starts-with($type, 'document')) then
                        'Document ' || hsg:document-number($target)
                    else
                        normalize-space(string-join($target//tei:teiHeader//tei:titleStmt/tei:title, ' '))
                return
                    if ($id = '' or $publication = '') then ()
                    else map { "id": $id, "publication": $publication, "label": $label }
};

(:~ Resolve a "../a/b.xml"-style relative path against a base collection path,
 : returning the absolute database path. Used to follow relatedItem targets
 : (fn:resolve-uri raises FORG0002 on a database path). :)
declare function hsg:resolve-relative($base as xs:string, $rel as xs:string) as xs:string {
    let $baseParts := tokenize($base, '/')[. != '']
    let $relParts := tokenize($rel, '/')[. != '']
    let $combined :=
        fold-left($relParts, $baseParts, function($acc, $part) {
            if ($part = '..') then $acc[position() != last()]
            else ($acc, $part)
        })
    return '/' || string-join($combined, '/')
};

(:~
 : Whether a node sits in an attachment's file. Attachments, and only
 : they, carry a relatedItem type="attachment-source" pointing at the file
 : they are attached to; frus-attachment-label is empty on most of them, so
 : it cannot tell. An attachment has no page of its own: it is rendered
 : inside its document. Public for hsgapi:is-attachment and search results.
 :)
declare function hsg:is-attachment($node as node()?) as xs:boolean {
    exists(root($node)/tei:TEI/tei:teiHeader//tei:relatedItem[@type = 'attachment-source'])
};

(:~
 : The file whose page renders a division file: the file itself, or for an
 : attachment the document it belongs to, followed up through nested
 : attachments (d161-a4-a1-a1 to d161-a4-a1 to d161-a4 to d161). Empty when
 : an attachment-source target does not resolve. Public for
 : hsgapi:docs-on-page (OP#1335) and search results.
 :)
declare function hsg:attachment-owner($tei as element(tei:TEI)?) as element(tei:TEI)? {
    hsg:attachment-owner($tei, 20)
};

(:~ hsg:attachment-owner with a bound on the nesting depth, in case the
 : attachment-source chain loops. :)
declare %private function hsg:attachment-owner($tei as element(tei:TEI)?, $depth as xs:integer) as element(tei:TEI)? {
    let $target := head($tei/tei:teiHeader//tei:relatedItem[@type = 'attachment-source']/@target)
    return
        if (empty($target)) then
            $tei
        else if ($depth le 0) then
            ()
        else
            hsg:attachment-owner(doc(hsg:resolve-relative(util:collection-name($tei), $target))/tei:TEI, $depth - 1)
};

(:~
 : The "Guide to Sources on Vietnam, 1969-1975" TEI monograph (OP#1301),
 : from the other-publications data package, rendered as a single page.
 : hsg-shell transformed it with the frus ODD; the guide's element inventory
 : (div/head/hi/p/lb/ref) is plain TEI the default ODD covers. Its ref
 : targets are absolute production URLs and stay untouched, exactly as the
 : reference's app:fix-links (which only rewrote $app-prefixed hrefs) left
 : them.
 :)
declare function hsg:vietnam-guide($context as map(*)) {
    let $doc := doc("/db/apps/other-publications/vietnam-guide/guide-to-sources-on-vietnam-1969-1975.xml")
    return page:transform($doc//tei:body/*)
};

(:~
 : A static content page from the app-owned data/content collection (OP#1313,
 : PR #46 review follow-up): the page's TEI document rendered through the
 : default ODD, replacing content transcribed into the HTML templates. Same
 : pattern as hsg:vietnam-guide above, but for app-owned documents; internal
 : links are encoded as app-root-relative ref targets, resolved against the
 : context path by the content-collection ref model in hsg-jinks.odd.
 :)
declare function hsg:content-page($context as map(*), $page as xs:string) {
    let $doc := doc($config:app-root || "/data/content/" || $page || ".xml")
    return page:transform($doc//tei:body/*)
};

(:~
 : A content page's display title, from its TEI header; the single static
 : template's breadcrumb uses it as the pb-i18n fallback (OP#1313, PR #50
 : review).
 :)
declare function hsg:content-title($context as map(*), $page as xs:string) as xs:string? {
    let $doc := doc($config:app-root || "/data/content/" || $page || ".xml")
    return normalize-space(head($doc//tei:titleStmt/tei:title))
};

(:~
 : Section navigation (OP#1571): the list of the site section a page belongs
 : to, for the left sidebar. A section is a top-level menu entry; its list
 : is that entry's dropdown, in the menu's order and wording (italics
 : included), so the sidebar always agrees with the menu. Two adjustments:
 :
 : - A page the menu files under More Resources but whose address is inside
 :   another section (A Short History, under /departmenthistory) is listed
 :   in that section, where its address puts it.
 : - Pages with no menu entry of their own are added after the menu's
 :   entries ($hsg:SECTION-EXTRAS).
 :
 : The current entry is the one whose address is the longest prefix of the
 : page's, so a page with no entry of its own marks the entry it sits under
 : (a person page under Department History marks Overview). Home and search
 : belong to no section and get nothing.
 :)
declare variable $hsg:SECTION-EXTRAS := map {
    "historicaldocuments": (
        (: Left the menu in OP#1612; kept in the section list. :)
        map { "id": "quarterly-releases", "url": "historicaldocuments/quarterly-releases" },
        map { "id": "pre-1861", "url": "historicaldocuments/pre-1861" },
        map { "id": "other-electronic-resources", "url": "historicaldocuments/other-electronic-resources" },
        map { "id": "vietnam-guide", "url": "historicaldocuments/guide-to-sources-on-vietnam-1969-1975" },
        map { "id": "citing-frus", "url": "historicaldocuments/citing-frus" }
    )
};

(:~
 : Pages that belong under a section entry their address doesn't fall
 : under: the Principal Officers and Chiefs of Mission listings (by name,
 : by year, by title, by country) are part of that publication, whose
 : entry is /departmenthistory/people/principals-chiefs.
 :)
declare variable $hsg:SECTION-PARENTS := map {
    "departmenthistory/people/by-name": "departmenthistory/people/principals-chiefs",
    "departmenthistory/people/by-year": "departmenthistory/people/principals-chiefs",
    "departmenthistory/people/principalofficers": "departmenthistory/people/principals-chiefs",
    "departmenthistory/people/chiefsofmission": "departmenthistory/people/principals-chiefs"
};

(:~
 : A subsection's own list (OP#1607, OP#1608): its title, then its
 : pages, each [label, address below the app root], above the section
 : list. The entry named by $current, or else the one whose address is the
 : longest prefix of the page's, is marked current.
 :)
declare function hsg:subsection-nav($context as map(*), $id as xs:string, $title as item()*, $entries as array(*)*, $current as xs:string?) as element(nav) {
    let $page := hsg:page-path($context)
    let $matches := $entries[$page = .?2 or starts-with($page, .?2 || "/")]
    let $marked := ($current, ($matches[string-length(.?2) = max($matches ! string-length(.?2))])[1]?2)[1]
    return
        <nav class="hsg-sidebar-panel hsg-subsection-nav" aria-labelledby="{$id}-heading">
            <h2 class="hsg-sidebar-panel__title" id="{$id}-heading">{$title}</h2>
            <ul class="usa-sidenav hsg-sidebar-panel__list">
            {
                for $entry in $entries
                return
                    <li class="usa-sidenav__item">
                        <a href="{$context?context-path}/{$entry?2}">
                        {
                            if ($entry?2 = $marked) then (
                                attribute class { "usa-current" },
                                attribute aria-current { if ($entry?2 = $page) then "page" else "true" }
                            ) else (),
                            $entry?1
                        }
                        </a>
                    </li>
            }
            </ul>
        </nav>
};

(:~ The page's path below the app root, without a leading or trailing slash. :)
declare function hsg:page-path($context as map(*)) as xs:string {
    let $uri := (request:get-attribute("javax.servlet.forward.request_uri"), request:get-uri())[1]
    let $app := "/" || tokenize($config:app-root, "/")[last()] || "/"
    let $path :=
        if (contains($uri, $app)) then substring-after($uri, $app) else replace($uri, "^/", "")
    return replace($path, "/+$", "")
};

declare function hsg:section-nav($context as map(*)) as element(nav)? {
    hsg:section-nav($context, ())
};

(:~
 : The section list with the current entry named by the page: $current is
 : the address (below the app root) of the entry to mark, for a page that
 : belongs under an entry its own address doesn't fall under (a Secretary's
 : biography under /departmenthistory/people/{id} marks "Biographies of the
 : Secretaries of State").
 :)
declare function hsg:section-nav($context as map(*), $current as xs:string?) as element(nav)? {
    let $page := hsg:page-path($context)
    let $parent :=
        for $prefix in map:keys($hsg:SECTION-PARENTS)
        where $page = $prefix or starts-with($page, $prefix || "/")
        return $hsg:SECTION-PARENTS($prefix)
    let $path := ($current, $parent, $page)[1]
    let $sections := $context?menu?items?*[exists(.?subitems)]
    let $all-entries :=
        for $section in $sections
        for $entry in ($section?subitems?*, $hsg:SECTION-EXTRAS($section?id))
        return map { "section": $section?id, "id": $entry?id, "url": $entry?url, "parent": $entry?parent }
    (: More Resources holds publications consciously moved out of their
       original place (Short History, under departmenthistory/): an entry
       only More Resources lists belongs to it, with every page below it,
       whatever its address (OP#1605) :)
    let $listed-elsewhere := $all-entries[.?section ne "resources"] ! .?url
    let $resources-only := $all-entries[.?section = "resources"][not(.?url = $listed-elsewhere)] ! .?url
    (: otherwise a section's own entries are those whose address is in its
       URL space; More Resources keeps the ones in no other section's space :)
    let $space := function($url as xs:string) {
        let $first := tokenize($url, "/")[1]
        return
            if (some $u in $resources-only satisfies ($url = $u or starts-with($url, $u || "/"))) then "resources"
            else if (exists($sections[.?id = $first])) then $first
            else if ($first = "countries") then "countries"
            else "resources"
    }
    let $section-of-page := $space($path)
    let $section := $sections[.?id = $section-of-page]
    where exists($section) and $path ne "" and not(starts-with($path, "search"))
    (: the section's own entries in the menu's order, then entries other
       sections list but whose address is in this one :)
    let $own := $all-entries[.?section = $section-of-page][$space(.?url) = $section-of-page]
    let $borrowed :=
        for $entry in $all-entries[.?section ne $section-of-page][$space(.?url) = $section-of-page]
        where not($entry?url = $own ! .?url)
        group by $url := $entry?url
        return $entry[1]
    let $ordered := ($own, $borrowed)
    let $matches := $ordered[$path = .?url or starts-with($path, concat(.?url, "/"))]
    let $current := ($matches[string-length(.?url) = max($matches ! string-length(.?url))])[1]
    let $heading-id := "section-nav-heading"
    return
        <nav class="hsg-sidebar-panel hsg-section-nav" aria-labelledby="{$heading-id}">
            <h2 class="hsg-sidebar-panel__title" id="{$heading-id}">{hsg:i18n("menu." || $section?id, $section?id)}</h2>
            <ul class="usa-sidenav hsg-sidebar-panel__list">
            {
                (: an entry with a parent ("parent" in the menu config:
                   Department History's People holds the Secretaries'
                   biographies and POCOM) is listed under it, in a sublist :)
                let $link := function($entry as map(*)) {
                    <a href="{$context?context-path}/{$entry?url}">
                    {
                        if ($entry?url = $current?url) then (attribute class { "usa-current" }, attribute aria-current { if ($entry?url = $page) then "page" else "true" }) else (),
                        hsg:i18n("menu." || $entry?id, $entry?id)
                    }
                    </a>
                }
                for $entry in $ordered[empty(.?parent) or not(.?parent = $ordered ! .?id)]
                let $children := $ordered[.?parent = $entry?id]
                return
                    <li class="usa-sidenav__item">
                    {
                        $link($entry),
                        if (exists($children)) then
                            <ul class="usa-sidenav__sublist">
                            {
                                for $child in $children
                                return <li class="usa-sidenav__item">{$link($child)}</li>
                            }
                            </ul>
                        else ()
                    }
                    </li>
            }
            </ul>
        </nav>
};
