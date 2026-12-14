xquery version "3.1";

module namespace hsgapi="http://teipublisher.com/api/hsg";

import module namespace vapi="http://teipublisher.com/api/view" at "lib/api/view.xql";
import module namespace config="http://www.tei-c.org/tei-simple/config" at "config.xqm";
import module namespace roaster="http://e-editiones.org/roaster";
import module namespace errors="http://e-editiones.org/roaster/errors";
import module namespace hsg-errors="https://history.state.gov/ns/site/hsg/errors" at "hsg-errors.xqm";
import module namespace hsg="https://history.state.gov/ns/templates/hsg" at "templates/hsg.xqm";
import module namespace global="http://e-editiones.org/tei-publisher/odd-global" at "odd-global.xqm";

declare namespace tei="http://www.tei-c.org/ns/1.0";

(:~
 : The key roaster reads the status code from. Rebuilt here rather than
 : imported: roaster.xqm does not re-export $router:RESPONSE_CODE.
 :)
declare namespace router="http://e-editiones.org/roaster/router";

(:~
 : Render a page that has no backing document of its own through vapi:html;
 : same idiom as devapi:render / aboutapi:render. The template name is fixed
 : by the caller instead of being declared as a parameter, so it cannot be
 : steered from the query string.
 :)
declare %private function hsgapi:render($request as map(*), $file as xs:string) {
    (: map:put, not an outer map:merge((`$request`, map{"parameters": ...})): both
       operands would carry a "parameters" key, and map:merge's default
       "use-first" duplicate policy silently keeps $request's original
       (unmerged) "parameters" map, discarding this function's own. map:put
       has no such ambiguity -- it always overwrites the single named key. :)
    vapi:html(map:put($request, "parameters", map:merge((
        $request?parameters,
        map { "file": $file }
    ))))
};

(:~
 : Landing page for the Historical Documents section: the presidential
 : administrations grid.
 :
 : Without this route the path falls through to the jinks-owned catch-all
 : /{docid}, which treats "historicaldocuments" as a document id and errors --
 : yet the breadcrumb links here from every content page.
 :)
declare function hsgapi:view-section($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/index")
};

(:~
 : The More Resources section landing, its Overview (OP#1605). The
 : reference has no such page: the menu's More Resources entries were all
 : it had.
 :)
declare function hsgapi:more-resources($request as map(*)) {
    hsgapi:render($request, "pages/more-resources")
};

(:~
 : Site landing page; "/" redirects here. The base profile's generic
 : /{file}.html route is not served (build.xml, target app-routes).
 :)
declare function hsgapi:index($request as map(*)) {
    hsgapi:render($request, "index")
};

(:~
 : Catch-all /{path}: the least specific route, so it only matches paths no
 : other route serves. Without it Roaster answers those itself, with a JSON
 : error, before any x-error-handler runs. This way they get the 404 page.
 :)
declare function hsgapi:not-found($request as map(*)) {
    hsg-errors:handle(map { "code": $errors:NOT_FOUND, "description": "no page at /" || $request?parameters?path })
};

(:~
 : Section pages under /historicaldocuments (OP#1291-#1295, #1299-#1305). Their literal
 : routes beat the parameterized /historicaldocuments/{publicationId} volume
 : route by Roaster path specificity; see the note on devapi:not-found in
 : developer-api.xql.
 :)
(:~
 : Shared renderer for the data-driven statics (OP#1313, PR #50 review):
 : one template, pages/historicaldocuments/content-page.html, fed the page
 : id; the template derives breadcrumb label (menu.{page-id} i18n key with
 : the content document's own title as fallback) and content from it.
 :)
declare %private function hsgapi:content-page($request as map(*), $page as xs:string) {
    vapi:html(
        map:put($request, "parameters", map:merge((
            $request?parameters,
            map { "file": "pages/historicaldocuments/content-page" }
        ))),
        map { "page-id": $page }
    )
};

declare function hsgapi:about-frus($request as map(*)) {
    hsgapi:content-page($request, "about-frus")
};

declare function hsgapi:citing-frus($request as map(*)) {
    hsgapi:content-page($request, "citing-frus")
};

declare function hsgapi:pre-1861($request as map(*)) {
    hsgapi:content-page($request, "pre-1861")
};

declare function hsgapi:other-electronic-resources($request as map(*)) {
    hsgapi:content-page($request, "other-electronic-resources")
};

declare function hsgapi:vietnam-guide($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/vietnam-guide")
};

(:~
 : The pre-1861 Serial Set subsection (OP#1303-#1305), backed by the
 : other-publications data package's serial-set document; rendering helpers
 : in modules/templates/serial-set.xqm. The browse route's region/subject
 : query parameters reach the template through the request map.
 :)
declare function hsgapi:serial-set($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/pre-1861/serial-set")
};

declare function hsgapi:serial-set-all($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/pre-1861/serial-set/all")
};

declare function hsgapi:serial-set-browse($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/pre-1861/serial-set/browse")
};

declare function hsgapi:status-of-the-series($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/status-of-the-series")
};

declare function hsgapi:frus-history($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/frus-history")
};

declare function hsgapi:ebooks($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/ebooks")
};

declare function hsgapi:quarterly-releases($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/quarterly-releases")
};

(:~
 : The ten quarterly-release announcement pages (OP#1295). Content is frozen
 : upstream (the digitization partnership's last release was 2018-q4), so each
 : announcement is a verbatim-ported static template and the id vocabulary is
 : a closed list; anything else is a real 404, not hsg-shell's error-page
 : fallthrough (precedent: #1130/#1166). The announcements deliberately do not
 : appear in the section sidebar, matching the reference's section-nav
 : exclusion (hsg-shell urls.xml).
 :)
declare variable $hsgapi:quarterly-release-ids :=
    ("2016-q3", "2016-q4", "2017-q1", "2017-q2", "2017-q3", "2017-q4",
     "2018-q1", "2018-q2", "2018-q3", "2018-q4");

declare function hsgapi:quarterly-release($request as map(*)) {
    let $releaseId := $request?parameters?releaseId
    return
        if ($releaseId = $hsgapi:quarterly-release-ids) then
            (: One template for all announcements since OP#1313; the content
               documents live in data/content/quarterly-releases/. :)
            vapi:html(
                map:put($request, "parameters", map:merge((
                    $request?parameters,
                    map { "file": "pages/historicaldocuments/quarterly-release" }
                ))),
                map { "release-id": $releaseId }
            )
        else
            error($errors:NOT_FOUND, "no quarterly release announcement " || $releaseId)
};

(:~
 : The FRUS History subsection (OP#1294), backed by the frus-history data
 : package (/db/apps/frus-history). The monograph landing page is the
 : frus-history route above; the fixed-segment sub-routes (documents,
 : research, events, appendix-a) beat the {sectionId} catch-all by Roaster
 : path specificity. Unknown ids 404 server-side, per the section's pattern.
 :)
declare variable $hsgapi:frus-history-root := "/db/apps/frus-history";

declare function hsgapi:frus-history-documents($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/frus-history/documents")
};

declare function hsgapi:frus-history-document($request as map(*)) {
    let $documentId := $request?parameters?documentId
    return
        if (doc-available($hsgapi:frus-history-root || "/documents/" || $documentId || ".xml")) then
            vapi:html(
                map:put($request, "parameters", map:merge((
                    $request?parameters,
                    map { "file": "pages/historicaldocuments/frus-history/document" }
                ))),
                map { "document-id": $documentId }
            )
        else
            error($errors:NOT_FOUND, "no frus-history document " || $documentId)
};

declare function hsgapi:frus-history-research($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/frus-history/research")
};

declare function hsgapi:frus-history-article($request as map(*)) {
    let $articleId := $request?parameters?articleId
    return
        if (doc-available($hsgapi:frus-history-root || "/articles/" || $articleId || ".xml")) then
            vapi:html(
                map:put($request, "parameters", map:merge((
                    $request?parameters,
                    map { "file": "pages/historicaldocuments/frus-history/article" }
                ))),
                map { "article-id": $articleId }
            )
        else
            error($errors:NOT_FOUND, "no frus-history article " || $articleId)
};

declare function hsgapi:frus-history-events($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/frus-history/events")
};

declare function hsgapi:frus-history-appendix-a($request as map(*)) {
    hsgapi:render($request, "pages/historicaldocuments/frus-history/appendix-a")
};

(:~
 : A division of the monograph renders; any other id of the book redirects
 : to the division page showing it (global:frus-history-path).
 :)
declare function hsgapi:frus-history-section($request as map(*)) {
    let $sectionId := $request?parameters?sectionId
    let $path := global:frus-history-path($sectionId)
    return
        if ($path = $sectionId) then
            vapi:html(
                map:put($request, "parameters", map:merge((
                    $request?parameters,
                    map { "file": "pages/historicaldocuments/frus-history/section" }
                ))),
                map { "section-id": $sectionId }
            )
        else if (exists($path)) then
            roaster:response(301, "text/plain", (), map {
                "Location": string-join(($config:context-path || "/historicaldocuments/frus-history", $path[. != ""]), "/")
            })
        else
            error($errors:NOT_FOUND, "no monograph division " || $sectionId || " in frus-history")
};

(:~
 : /historicaldocuments/{publicationId} serves two kinds of page from one
 : path, the same split hsg-shell's controller made: an administration
 : landing page when the id is a slug in the administrations taxonomy
 : (lincoln, nixon-ford, cleveland-22, ...), otherwise a volume. Volumes all
 : start with "frus" and no administration slug does, so the vocabularies
 : cannot collide; unknown ids fall through to the volume branch and 404
 : there.
 :
 : The stub routes above are literal paths and beat this parameterized one by
 : Roaster path specificity, so their slugs never reach this dispatch.
 :)
declare function hsgapi:view($request as map(*)) {
    let $publicationId := $request?parameters?publicationId
    let $_ := util:log("INFO", "publicationId: " || $publicationId)
    return
        if (exists(hsg:administration($publicationId))) then
            vapi:html(
                map:put($request, "parameters", map:merge((
                    $request?parameters,
                    map { "file": "pages/historicaldocuments/administration" }
                ))),
                map { "administration-id": $publicationId }
            )
        (: Checked here: for a missing file jinks' config:get-document falls
           back to an id() lookup across every FRUS file, about 2 s on the
           full data. :)
        else if (not(doc-available($config:data-default || "/" || $publicationId || "/" || $publicationId || ".xml"))) then
            error($errors:NOT_FOUND, "no volume " || $publicationId)
        else
            vapi:view(map:put($request, "parameters", map:merge((
                $request?parameters,
                map {
                    "docid": $config:frus-volumes || "/" || $publicationId || "/" || $publicationId || ".xml",
                    (: fixed here, not a query parameter, so a URL cannot choose the template :)
                    "template": "pages/volume/landing.html"
                }
            ))))
};

declare function hsgapi:view-interior($request as map(*)) {
    let $publicationId := $request?parameters?publicationId
    let $divisionId := $request?parameters?divisionId
    let $_ := util:log("INFO", "publicationId: " || $publicationId || " divisionId: " || $divisionId)
    let $volume := $config:data-default || "/" || $publicationId
    (: collection() raises FODC0002 for an unknown volume on eXist 7 :)
    let $found := (if (xmldb:collection-available($volume)) then collection($volume) else ())/id($divisionId)
    let $doc := $found
        [not(self::tei:divGen)]
        [not(self::tei:pb)]
        (: The volume root marks where the printed TOC goes with
           <divGen xml:id="toc"/>, so id("toc") resolves both that
           placeholder and the real front-matter division (OP#1306);
           only the division has a page. A page break's id resolves the
           same way, and is its page image's URL (the facsimile page
           below); it used to serve an accidental near-empty division page
           (OP#1315). :)
    return
        (: A printed page's image is at its page break's id, as frus-tei
           writes it (pg316, pgXIX, pg-seq-0543-map-1, OP#1335). A page
           break can appear more than once with its id, as when an
           attachment's file is also copied into its parent's (frus1861
           pg413), so every match must carry exactly the requested id. :)
        if (hsgapi:is-page($found, $divisionId)) then
            hsgapi:view-facsimile($request, $publicationId, $divisionId)
        (: hsg-shell served pg_316, from the legacy data's ids, which were
           never canonical but were cited (the Citing the Foreign Relations
           Series page told readers to): a 301 to the page's id, when the
           volume has that page; any other pg_ form 404s below. :)
        else if (matches($divisionId, "^pg_[0-9A-Za-z]+$")
                and hsgapi:is-page((if (xmldb:collection-available($volume)) then collection($volume) else ())/id(replace($divisionId, "^pg_", "pg")), replace($divisionId, "^pg_", "pg"))) then
            hsgapi:redirect-permanent(
                $config:context-path || "/historicaldocuments/" || $publicationId || "/" || replace($divisionId, "^pg_", "pg")
                || (request:get-query-string()[. ne ""] ! ("?" || .)))
        else if (not(hsgapi:is-exact-division($doc, $divisionId))) then
            (: id() tokenizes its argument on whitespace, so "d1 d3" resolves to two
               elements and "d1 " to one -- the first crashed root($doc) with a raw
               XPTY0004 and the second served d1's page under a second URL. Anything
               that is not exactly one element whose xml:id is the requested id is a
               miss. :)
            error($errors:NOT_FOUND, "no division " || $divisionId || " in " || $publicationId)
        else if (hsgapi:is-attachment($doc)) then
            (: Attachments have no page of their own: they are rendered inline in
               the document that xincludes them, and the reference site 404s their
               URL. The data disagrees -- each carries a relatedItem type="canonical"
               advertising this very URL -- but the reference site is authoritative
               here. Their notes belong to the parent's consolidated footnote list,
               so a standalone page could not render them anyway. :)
            error($errors:NOT_FOUND, "division " || $divisionId || " is an attachment of "
                || hsgapi:attachment-parent($doc) || " and has no page of its own")
        else if (not(hsgapi:volume-published($publicationId))) then
            (: An anticipated (uncleared) volume: the v2 data ships
               chapter-title scaffolding before publication. hsg-shell 404'd
               interior divs of volumes not at least partially published
               (its config.xqm select-section); same volume-level contract
               here (OP#1337) -- a partially-published volume's pending
               divisions stay reachable, as on the reference site. :)
            error($errors:NOT_FOUND, "division " || $divisionId || " of "
                || $publicationId || " is not yet published")
        else
            (: Divisions that list their children (chapters, compilations,
               subchapters) get their own template (OP#1479); documents and
               sections stay on the interior template. The route has no
               "template" parameter: the handler fixes it. :)
            let $type := normalize-space((root($doc)//tei:bibl[@type = 'frus-division-type'])[1])
            let $template :=
                if ($type = $hsgapi:LISTING-DIVISION-TYPES) then
                    "pages/volume/division-listing.html"
                else
                    "pages/volume/interior.html"
            return
                vapi:view(map:put($request, "parameters", map:merge((
                    $request?parameters,
                    map {
                        "docid": substring-after(document-uri(root($doc)), $config:data-root || '/'),
                        "template": $template
                    }
                ))))
};

(:~ Division types rendered as a listing of their children (OP#1479). :)
declare variable $hsgapi:LISTING-DIVISION-TYPES := ("chapter", "chapter-pending", "compilation", "subchapter");

(:~
 : Whether a volume is at least partially published: its volume-root
 : document's revisionDesc status. hsg-shell's select-section used exactly
 : this volume-level gate, and the reference site's behaviour follows it
 : (OP#1337 review): a partially-published volume serves ALL its division
 : pages, pending ones included (frus1977-80v27's pending chapters are
 : listed, marked and clickable on the reference); only a volume with no
 : published content at all ('being-cleared') 404s its
 : interior. A missing status fails closed, like hsg-shell.
 :)
declare %private function hsgapi:volume-published($publicationId as xs:string) as xs:boolean {
    let $volume := $config:data-default || "/" || $publicationId || "/" || $publicationId || ".xml"
    return
        doc-available($volume)
        and doc($volume)//tei:revisionDesc/@status = ("published", "partially-published")
};

(:~
 : Whether id() found a page break, and only page breaks with exactly
 : that id (see hsgapi:view-interior).
 :)
declare %private function hsgapi:is-page($found as node()*, $id as xs:string) as xs:boolean {
    exists($found[self::tei:pb]) and (every $pb in $found satisfies $pb[self::tei:pb]/@xml:id = $id)
};

(:~
 : A 301 with a Location header, built from the raw router:RESPONSE_*
 : QNames as dhapi:redirect builds its 302.
 :)
declare %private function hsgapi:redirect-permanent($url as xs:string) as map(*) {
    map {
        xs:QName("router:RESPONSE_CODE"): 301,
        xs:QName("router:RESPONSE_HEADERS"): map { "Location": $url },
        xs:QName("router:RESPONSE_TYPE"): "text/html",
        xs:QName("router:RESPONSE_BODY"): ""
    }
};

(:~
 : The facsimile page of a printed page (OP#1335), at its page break's id
 : (pg316, pgXIX): 404 when the volume has no such page or no scan for
 : it, and otherwise render the facsimile
 : template with a facsimile map carrying what the viewer needs:
 : the IIIF image identifier, the static PNG fallback and the neighbouring
 : pages from the volume's surface sequence ({vol}_includes.xml).
 :)
declare %private function hsgapi:view-facsimile($request as map(*), $publicationId as xs:string, $divisionId as xs:string) {
    let $pbId := $divisionId
    let $volume := $config:data-default || "/" || $publicationId
    let $pb := ((if (xmldb:collection-available($volume)) then collection($volume) else ())/id($pbId))[self::tei:pb][1]
    let $image := if (exists($pb)) then global:iiif-facs-id((), $pb) else ()
    return
        if (empty($image)) then
            error($errors:NOT_FOUND, "no page " || $divisionId || " in " || $publicationId)
        else
            let $includes := $config:data-default || "/" || $publicationId || "/" || $publicationId || "_includes.xml"
            let $surface :=
                if (doc-available($includes)) then
                    (doc($includes)//tei:surface[@start = "#" || $pbId])[1]
                else
                    ()
            let $prev := hsgapi:facsimile-neighbour($volume, $surface/preceding-sibling::tei:surface[@start][1])
            let $next := hsgapi:facsimile-neighbour($volume, $surface/following-sibling::tei:surface[@start][1])
            return
                vapi:html(
                    map:put($request, "parameters", map:merge((
                        $request?parameters,
                        map { "file": "pages/volume/facsimile" }
                    ))),
                    (: No "data" entry pointing at the volume root here: on
                       eXist 7 vapi:html's outer map:merge keeps the first
                       occurrence of a key and context.json already carries
                       "data", so it would be dropped silently. The template
                       instead resolves everything from this facsimile map
                       (hsg:facsimile-title / hsg:facsimile-trail). :)
                    map {
                        "facsimile": map {
                            "publication": $publicationId,
                            "n": string($pb/@n),
                            "image": $image,
                            "png": $surface/tei:graphic[@mimeType = "image/png"]/@url/string(),
                            "prev": $prev?id,
                            "prev-n": $prev?n,
                            "next": $next?id,
                            "next-n": $next?n,
                            "docs": hsgapi:docs-on-page($config:data-default || "/" || $publicationId, string($pb/@facs))
                        }
                    }
                )
};

(:~
 : The documents whose printed text appears on the page with scan number
 : $facs, for the "Show Documents on this Page" panel (hsg-shell
 : side:docs-on-page parity, OP#1335). In the v1 single-file data hsg-shell
 : walked the span from the page's pb to the next; in the per-division v2
 : data the same set falls out of one containment test: a division overlaps
 : a page exactly when its file carries a pb with that scan number -- the
 : canonical pb when the page starts inside the division, the id-less
 : continuation pb at the fragment start when the division begins mid-page.
 : (Boundary pbs between documents were hoisted into the chapter files,
 : which the document-type filter drops, matching the reference's exclusion
 : of a document starting exactly at the top of the next page.)
 :
 : Attachments carry the pbs of the pages inside them but have no page of
 : their own (see hsgapi:is-attachment), so they resolve to the document
 : they belong to, through any nested attachments (hsg:attachment-owner).
 : Returned newest-print-order first, i.e. by document number.
 :)
declare %private function hsgapi:docs-on-page($volume-collection as xs:string, $facs as xs:string) as array(*) {
    let $entries :=
        for $tei in collection($volume-collection)/tei:TEI[descendant::tei:pb[@facs = $facs]]
        let $owner := hsg:attachment-owner($tei)
        let $type := normalize-space(($owner//tei:bibl[@type = 'frus-division-type'])[1])
        where starts-with($type, 'document')
        let $id := normalize-space(($owner//tei:bibl[@type = 'frus-division-id'])[1])
        where $id != ''
        let $number := hsg:document-number($owner)
        group by $id
        let $number := head($number)
        order by
            (if ($number castable as xs:integer) then xs:integer($number) else 2147483647),
            $id
        return
            map {
                "id": $id,
                "label":
                    if ($number != '') then
                        "Document " || $number
                    else
                        normalize-space(string-join(head($owner)//tei:teiHeader//tei:titleStmt/tei:title, ' '))
            }
    return array { $entries }
};

(:~
 : Page id and printed page number of a neighbouring facsimile surface: the
 : page break its @start points to (#pg315 is pg315, "315"; #pg-seq-0543-map-1
 : is "[Map 1]"). Empty when the pointer resolves to no page break in the
 : volume, which then simply gets no pager entry.
 :)
declare %private function hsgapi:facsimile-neighbour($volume as xs:string, $surface as element()?) as map(*)? {
    let $target := substring-after($surface/@start, "#")
    let $pb := if ($target ne "") then (collection($volume)/id($target)[self::tei:pb])[1] else ()
    return
        if (exists($pb)) then
            map {
                "id": $target,
                "n": string($pb/@n)
            }
        else
            ()
};

(:~
 : Whether id() resolved to exactly the requested division. Guards two ways
 : id()'s whitespace tokenization bites: several ids in one path segment
 : ("d1%20d3") resolve to several elements, and a trailing or leading space
 : ("d1%20") still resolves to the division itself.
 :)
declare function hsgapi:is-exact-division($doc as node()*, $divisionId as xs:string) as xs:boolean {
    count($doc) eq 1 and $doc/@xml:id = $divisionId
};

(:~
 : An attachment is recognized by its attachment-source relatedItem (see
 : hsg:is-attachment), not by its frus-attachment-label, which most
 : attachments leave empty: checking the label served those as pages of
 : their own. Its number is read from frus-division-n like any document's
 : ("185.1" for d185's first attachment).
 :)
declare function hsgapi:is-attachment($doc as node()?) as xs:boolean {
    exists($doc) and hsg:is-attachment($doc)
};

declare function hsgapi:attachment-parent($doc as node()?) as xs:string {
    (root($doc)//tei:relatedItem[@type='attachment-source']/@target/string(), "its parent")[1]
};
