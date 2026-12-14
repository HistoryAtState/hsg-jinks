xquery version "3.1";

(:~
 : Last-Modified and 304 Not Modified for the page routes (OP#1471).
 :
 : lm:use is a Roaster middleware (guarded by mw:guard in modules/lib/api.xql)
 : for the page routes. It answers a conditional request (If-Modified-Since)
 : that is not older with 304 through the shared middleware signal, without
 : calling the handler, and otherwise adds a Last-Modified date to the
 : response. Roaster merges that header into the handler's response; an error
 : the handler raises is answered without it.
 :
 : Each page route has a rule in $lm:RULES, keyed by its operationId, that
 : names the sources the page's content comes from, as hsg-shell's
 : $config:PUBLICATIONS did per publication:
 :
 : - a data package: the commit time in its repo.xml, which a release build
 :   fills in. A package without one (a local, non-release build) adds no
 :   date: the time it was installed says nothing about its content.
 : - one file, or one collection, of a data package, by its path below the
 :   package, with {name} standing for the route's path parameter of that
 :   name: the commit date of that file (the latest over the collection) in
 :   the package's .last-modified tree, which mirrors the data's layout
 :   (frus-tei/.last-modified/data/frus1981-88v05/frus1981-88v05.xml). Without
 :   an entry (a package built without .last-modified, a file it does not
 :   track, an id that is not a plain path segment) the package date stands
 :   in, never nothing.
 : - an optional file (lm:optional-file): a file the page shows only if it
 :   exists, such as a Secretary's biography. Its entry date when it has one;
 :   the package date only when the data file exists but has no entry (a
 :   package built without .last-modified); otherwise nothing, so the pages
 :   without the file do not take the package's date.
 : - $lm:THIS_YEAR: the start of the current year, for pages that list this
 :   year's and last year's items, so that they change at New Year.
 :
 : lm:page-date gives the latest of a page's sources; the middleware never
 : sends a date before the editorial date ($lm:EDITORIAL_DATE_TIME), which
 : covers what the sources do not: the app's templates, ODD and page chrome,
 : which every page renders. The app counts as a source only where its own
 : data (data/content, data/administrations, the tags taxonomy) or a fixed
 : template is the page's content.
 :
 : A page route without a rule gets the latest date of the app and every data
 : package (lm:site-date), as all pages did before the rules.
 :)
module namespace lm="https://history.state.gov/ns/site/hsg/last-modified";

import module namespace config="http://www.tei-c.org/tei-simple/config" at "config.xqm";
import module namespace roaster="http://e-editiones.org/roaster";
import module namespace mw="https://history.state.gov/ns/site/hsg/middleware" at "middleware.xqm";

declare namespace repo="http://exist-db.org/xquery/repo";
declare namespace router="http://e-editiones.org/roaster/router";

(: the data packages the app reads :)
declare variable $lm:CAROUSEL := "/db/apps/carousel";
declare variable $lm:CONFERENCES := "/db/apps/conferences";
declare variable $lm:FRUS := $config:data-root;
declare variable $lm:FRUS_HISTORY := "/db/apps/frus-history";
declare variable $lm:GSH := "/db/apps/gsh";
declare variable $lm:HAC := "/db/apps/hac";
declare variable $lm:MILESTONES := "/db/apps/milestones";
declare variable $lm:OTHER_PUBLICATIONS := "/db/apps/other-publications";
declare variable $lm:POCOM := "/db/apps/pocom";
declare variable $lm:RDCR := "/db/apps/rdcr";
declare variable $lm:TAGS := "/db/apps/tags";
declare variable $lm:TRAVELS := "/db/apps/travels";
declare variable $lm:VISITS := "/db/apps/visits";
declare variable $lm:WWDAI := "/db/apps/wwdai";

declare variable $lm:PACKAGES := (
    $lm:CAROUSEL, $lm:CONFERENCES, $lm:FRUS, $lm:FRUS_HISTORY, $lm:GSH, $lm:HAC,
    $lm:MILESTONES, $lm:OTHER_PUBLICATIONS, $lm:POCOM, $lm:RDCR, $lm:TAGS,
    $lm:TRAVELS, $lm:VISITS, $lm:WWDAI
);

(: the packages the search page searches: the keys of $srch:COLLECTIONS
   (modules/templates/search.xqm) :)
declare variable $lm:SEARCH_PACKAGES := (
    $lm:CONFERENCES, $lm:FRUS, $lm:FRUS_HISTORY, $lm:HAC, $lm:MILESTONES,
    $lm:OTHER_PUBLICATIONS, $lm:POCOM, $lm:RDCR, $lm:TRAVELS, $lm:VISITS, $lm:WWDAI
);

(: the API modules whose routes serve pages or feeds; their not-found handlers
   are excluded. The /services routes stay out: volume-images lists the asset
   bucket, which has no date here, and both serve the publishing tools. :)
declare variable $lm:PAGE_APIS := (
    "aboutapi", "confapi", "countryapi", "dhapi", "devapi", "eduapi", "hsgapi",
    "milapi", "ogapi", "opdsapi", "searchapi", "tagapi"
);

declare variable $lm:EPOCH := xs:dateTime("1970-01-01T00:00:00Z");

(: The editorial date: the earliest Last-Modified of every page, as hsg-shell's
 : $config:EDITORIAL_DATE_TIME. Moving it forward makes caches refetch every
 : page requested after it, e.g. once a site-wide change is published. :)
declare variable $lm:EDITORIAL_DATE_TIME := xs:dateTime("2026-12-14T22:30:00Z");

(: the key roaster reads a response map's headers from; roaster.xqm does not re-export it :)
declare variable $lm:RESPONSE_HEADERS := xs:QName("router:RESPONSE_HEADERS");

(: A path parameter only stands in a path as one plain segment. :)
declare variable $lm:SEGMENT := "^[A-Za-z0-9_][A-Za-z0-9_.\-]*$";

declare variable $lm:APP := lm:package($config:app-root);
declare variable $lm:THIS_YEAR := map { "special": "this-year" };

(:~
 : The sources of each page route, by operationId: a sequence of sources, or
 : a function of the route's parameters returning them.
 :)
declare variable $lm:RULES := map {
    (: about-api.json :)
    "aboutapi:index": $lm:APP,
    "aboutapi:view-faq": lm:file($lm:OTHER_PUBLICATIONS, "faq/faq.xml"),
    "aboutapi:view-faq-section": lm:file($lm:OTHER_PUBLICATIONS, "faq/faq.xml"),
    "aboutapi:view-hac": lm:file($lm:HAC, "hac.xml"),
    "aboutapi:view-hac-section": lm:file($lm:HAC, "hac.xml"),
    "aboutapi:contact-us": $lm:APP,
    "aboutapi:the-historian": $lm:APP,
    "aboutapi:recent-publications": (lm:package($lm:FRUS), $lm:THIS_YEAR),
    "aboutapi:reports": $lm:APP,
    "aboutapi:content-warning": $lm:APP,

    (: conferences-api.json; every page's sidebar lists every conference :)
    "confapi:index": lm:collection($lm:CONFERENCES, "data"),
    "confapi:view": lm:collection($lm:CONFERENCES, "data"),
    "confapi:view-section": lm:collection($lm:CONFERENCES, "data"),

    (: countries-api.json; an article links the other publication's article
       on the same country :)
    "countryapi:index": lm:collection($lm:RDCR, "articles"),
    "countryapi:list": lm:collection($lm:RDCR, "articles"),
    "countryapi:view": (
        lm:file($lm:RDCR, "articles/{countryId}.xml"),
        lm:optional-file($lm:WWDAI, "articles/{countryId}.xml")
    ),
    "countryapi:archives-index": $lm:APP,
    "countryapi:archives-list": lm:collection($lm:WWDAI, "articles"),
    "countryapi:archives-view": (
        lm:file($lm:WWDAI, "articles/{archiveId}.xml"),
        lm:optional-file($lm:RDCR, "articles/{archiveId}.xml")
    ),

    (: departmenthistory-api.json; POCOM role listings name places from gsh :)
    "dhapi:index": $lm:APP,
    "dhapi:people": $lm:APP,
    "dhapi:chiefs": $lm:APP,
    "dhapi:principals-chiefs": $lm:APP,
    "dhapi:travels": $lm:APP,
    "dhapi:couriers": $lm:APP,
    "dhapi:marine-corps": $lm:APP,
    "dhapi:wwi": $lm:APP,
    "dhapi:courier-film": $lm:APP,
    "dhapi:short-history": lm:file($lm:OTHER_PUBLICATIONS, "short-history/short-history.xml"),
    "dhapi:short-history-section": lm:file($lm:OTHER_PUBLICATIONS, "short-history/short-history.xml"),
    "dhapi:buildings": lm:file($lm:OTHER_PUBLICATIONS, "buildings/buildings.xml"),
    "dhapi:buildings-section": lm:file($lm:OTHER_PUBLICATIONS, "buildings/buildings.xml"),
    "dhapi:secretaries": lm:package($lm:POCOM),
    "dhapi:person": (
        lm:package($lm:POCOM),
        lm:package($lm:GSH),
        lm:optional-file($lm:OTHER_PUBLICATIONS, "secretary-bios/{personId}.xml")
    ),
    "dhapi:people-by-name": lm:package($lm:POCOM),
    "dhapi:people-by-name-letter": (lm:package($lm:POCOM), lm:package($lm:GSH)),
    "dhapi:people-by-year": ($lm:APP, $lm:THIS_YEAR),
    "dhapi:people-by-year-year": (lm:package($lm:POCOM), lm:package($lm:GSH), $lm:THIS_YEAR),
    "dhapi:principal-officers": lm:package($lm:POCOM),
    "dhapi:principal-officers-role": lm:package($lm:POCOM),
    "dhapi:chiefs-by-country": (lm:package($lm:POCOM), lm:package($lm:GSH)),
    "dhapi:chiefs-by-organization": lm:package($lm:POCOM),
    "dhapi:chiefs-listing": (lm:package($lm:POCOM), lm:package($lm:GSH)),
    "dhapi:travels-president": lm:package($lm:TRAVELS),
    "dhapi:travels-secretary": (lm:package($lm:TRAVELS), lm:package($lm:POCOM)),
    "dhapi:travels-president-listing": (lm:package($lm:TRAVELS), lm:package($lm:POCOM)),
    "dhapi:travels-secretary-listing": (lm:package($lm:TRAVELS), lm:package($lm:POCOM)),
    "dhapi:visits": lm:package($lm:VISITS),
    "dhapi:visits-listing": lm:package($lm:VISITS),

    (: developer-api.json :)
    "devapi:index": $lm:APP,
    "devapi:catalog": $lm:APP,

    (: education-api.json :)
    "eduapi:index": lm:file($lm:OTHER_PUBLICATIONS, "education/modules/modules.xml"),
    "eduapi:modules": lm:collection($lm:OTHER_PUBLICATIONS, "education"),
    "eduapi:view-module": (
        lm:file($lm:OTHER_PUBLICATIONS, "education/modules/modules.xml"),
        lm:file($lm:OTHER_PUBLICATIONS, "education/introductions/{moduleId}.xml")
    ),

    (: hsg-api.json :)
    "hsgapi:index": ($lm:APP, lm:package($lm:CAROUSEL)),
    "hsgapi:view-section": $lm:APP,
    "hsgapi:about-frus": $lm:APP,
    "hsgapi:citing-frus": $lm:APP,
    "hsgapi:pre-1861": $lm:APP,
    "hsgapi:other-electronic-resources": $lm:APP,
    "hsgapi:more-resources": $lm:APP,
    "hsgapi:quarterly-releases": $lm:APP,
    "hsgapi:quarterly-release": $lm:APP,
    "hsgapi:vietnam-guide":
        lm:file($lm:OTHER_PUBLICATIONS, "vietnam-guide/guide-to-sources-on-vietnam-1969-1975.xml"),
    "hsgapi:serial-set": lm:file($lm:OTHER_PUBLICATIONS, "serial-set/pre-1861.xml"),
    "hsgapi:serial-set-all": lm:file($lm:OTHER_PUBLICATIONS, "serial-set/pre-1861.xml"),
    "hsgapi:serial-set-browse": lm:file($lm:OTHER_PUBLICATIONS, "serial-set/pre-1861.xml"),
    "hsgapi:status-of-the-series": (lm:package($lm:FRUS), $lm:THIS_YEAR),
    "hsgapi:ebooks": (lm:package($lm:FRUS), lm:file($lm:FRUS_HISTORY, "monograph/frus-history.xml")),
    "hsgapi:frus-history": lm:file($lm:FRUS_HISTORY, "monograph/frus-history.xml"),
    "hsgapi:frus-history-section": lm:file($lm:FRUS_HISTORY, "monograph/frus-history.xml"),
    (: the chart's html and json files have no .last-modified entry :)
    "hsgapi:frus-history-appendix-a": lm:package($lm:FRUS_HISTORY),
    (: a document or article page links its neighbours by title :)
    "hsgapi:frus-history-documents": lm:collection($lm:FRUS_HISTORY, "documents"),
    "hsgapi:frus-history-document": lm:collection($lm:FRUS_HISTORY, "documents"),
    "hsgapi:frus-history-research": lm:collection($lm:FRUS_HISTORY, "articles"),
    "hsgapi:frus-history-article": lm:collection($lm:FRUS_HISTORY, "articles"),
    "hsgapi:frus-history-events": lm:collection($lm:FRUS_HISTORY, "events"),
    (: a volume's landing page or an administration's (hsgapi:view); the
       landing page's tags panel names its tags from the app's taxonomy, left
       to the editorial date; an administration page lists its volumes and
       names its presidents from travels :)
    "hsgapi:view": function($parameters as map(*)?) as map(*)+ {
        let $id := lm:expand("{publicationId}", $parameters)
        return
            if (exists($id) and xmldb:collection-available($config:data-default || "/" || $id)) then
                lm:collection($lm:FRUS, $config:frus-volumes || "/{publicationId}")
            else
                ($lm:APP, lm:package($lm:FRUS), lm:package($lm:TRAVELS))
    },
    (: a division renders its neighbours and the volume's table of contents :)
    "hsgapi:view-interior": lm:collection($lm:FRUS, $config:frus-volumes || "/{publicationId}"),

    (: milestones-api.json; every page but an article's lists all eras :)
    "milapi:index": lm:collection($lm:MILESTONES, "chapters"),
    "milapi:all": lm:collection($lm:MILESTONES, "chapters"),
    "milapi:view": lm:collection($lm:MILESTONES, "chapters"),
    "milapi:view-section": lm:file($lm:MILESTONES, "chapters/{eraId}.xml"),

    (: opengov-api.json :)
    "ogapi:index": $lm:APP,
    "ogapi:frus-latest-page": $lm:APP,
    "ogapi:frus-metadata-page": $lm:APP,
    "ogapi:frus-latest-feed": lm:package($lm:FRUS),
    "ogapi:frus-metadata-feed": lm:package($lm:FRUS),

    (: search-api.json :)
    "searchapi:search": $lm:SEARCH_PACKAGES ! lm:package(.),
    "searchapi:tips": $lm:APP,

    (: tags-api.json; the taxonomy ships with the app, the tagged resources
       are FRUS volumes and Secretaries' biographies :)
    "tagapi:index": ($lm:APP, lm:package($lm:FRUS), lm:collection($lm:OTHER_PUBLICATIONS, "secretary-bios")),
    "tagapi:all": $lm:APP,
    "tagapi:view": ($lm:APP, lm:package($lm:FRUS), lm:collection($lm:OTHER_PUBLICATIONS, "secretary-bios")),

    (: opds-catalog-api.json; the ebook feeds list the volumes with an epub,
       as the ebooks page does, and browse and search read the tags package's
       taxonomy :)
    "opdsapi:catalog": $lm:APP,
    "opdsapi:all": lm:package($lm:FRUS),
    "opdsapi:recent": lm:package($lm:FRUS),
    "opdsapi:browse": (lm:package($lm:TAGS), lm:package($lm:FRUS)),
    "opdsapi:search": lm:package($lm:TAGS)
};

declare function lm:use($request as map(*), $response as map(*)) as map(*)+ {
    let $operationId := $request?config?operationId
    let $lastModified :=
        if (lm:is-page-route($operationId)) then
            lm:last-modified($operationId, $request?parameters)
        else
            ()
    let $since := lm:if-modified-since()
    return
        if (empty($lastModified)) then
            ($request, $response)
        else if (exists($since) and $lastModified le $since) then (
            mw:answer($request, roaster:response(304, (), (), map { "Last-Modified": lm:http-date($lastModified) })),
            $response
        ) else (
            $request,
            map:put($response, $lm:RESPONSE_HEADERS, map:merge((
                $response($lm:RESPONSE_HEADERS),
                map { "Last-Modified": lm:http-date($lastModified) }
            )))
        )
};

declare function lm:is-page-route($operationId as xs:string?) as xs:boolean {
    exists($operationId)
    and substring-before($operationId, ":") = $lm:PAGE_APIS
    and substring-after($operationId, ":") ne "not-found"
};

(:~
 : A page's Last-Modified: its date, but never before the editorial date, to
 : the second: HTTP dates carry no fractions, so If-Modified-Since compares
 : in seconds.
 :)
declare function lm:last-modified($operationId as xs:string, $parameters as map(*)?) as xs:dateTime {
    max(($lm:EDITORIAL_DATE_TIME, lm:page-date($operationId, $parameters)))
    => adjust-dateTime-to-timezone(xs:dayTimeDuration("PT0H"))
    => format-dateTime("[Y0001]-[M01]-[D01]T[H01]:[m01]:[s01]Z")
    => xs:dateTime()
};

(:~
 : The latest date of the sources of a page route's rule, given the route's
 : parameters, before the editorial date applies; the latest date of the
 : app and every data package for a route without a rule. Empty when no
 : source has a date.
 :)
declare function lm:page-date($operationId as xs:string, $parameters as map(*)?) as xs:dateTime? {
    let $rule := $lm:RULES($operationId)
    return
        if (empty($rule)) then
            lm:site-date()
        else
            let $sources := if ($rule instance of map(*)+) then $rule else $rule($parameters)
            return max($sources ! lm:source-date(., $parameters))
};

(:~ The latest package date of the app and its data packages. :)
declare function lm:site-date() as xs:dateTime? {
    max(($config:app-root, $lm:PACKAGES) ! lm:package-date(.))
};

declare function lm:package-date($root as xs:string) as xs:dateTime? {
    if (doc-available($root || "/repo.xml")) then
        doc($root || "/repo.xml")/repo:meta/@commit-time[. castable as xs:integer]
        ! ($lm:EPOCH + xs:dayTimeDuration("PT" || . || "S"))
    else
        ()
};

(:~ A data package as a source. :)
declare function lm:package($root as xs:string) as map(*) {
    map { "package": $root }
};

(:~ A file of a data package as a source; $path is relative to the package. :)
declare function lm:file($root as xs:string, $path as xs:string) as map(*) {
    map { "package": $root, "file": $path }
};

(:~
 : A file of a data package that the page shows only if it exists, as a
 : source: no date when the file does not exist.
 :)
declare function lm:optional-file($root as xs:string, $path as xs:string) as map(*) {
    map { "package": $root, "file": $path, "optional": true() }
};

(:~ A collection of a data package, with its subcollections, as a source. :)
declare function lm:collection($root as xs:string, $path as xs:string) as map(*) {
    map { "package": $root, "collection": $path }
};

declare function lm:source-date($source as map(*), $parameters as map(*)?) as xs:dateTime? {
    switch ($source?special)
        case "this-year" return
            xs:dateTime(year-from-date(current-date()) || "-01-01T00:00:00Z")
        default return
            if ($source?optional) then
                let $root := $source?package
                for $path in lm:expand($source?file, $parameters)
                where doc-available($root || "/" || $path)
                return (lm:file-date($root, $path), lm:package-date($root))[1]
            else
                let $root := $source?package
                let $entry :=
                    if (exists($source?file)) then
                        lm:expand($source?file, $parameters) ! lm:file-date($root, .)
                    else if (exists($source?collection)) then
                        lm:expand($source?collection, $parameters) ! lm:collection-date($root, .)
                    else
                        ()
                return ($entry, lm:package-date($root))[1]
};

(:~
 : $template with each {name} replaced by the parameter of that name; empty
 : if one is missing, not a single atomic value or not a plain path segment.
 :)
declare function lm:expand($template as xs:string, $parameters as map(*)?) as xs:string? {
    let $names := analyze-string($template, "\{([^}]+)\}")//fn:group ! string(.)
    let $parameter := function($name) { map:get(($parameters, map {})[1], $name) }
    where every $name in $names satisfies (
        let $value := $parameter($name)
        return $value instance of xs:anyAtomicType and matches(string($value), $lm:SEGMENT)
    )
    let $values := $names ! string($parameter(.))
    return
        fold-left(1 to count($names), $template, function($path, $i) {
            replace($path, "\{" || $names[$i] || "\}", $values[$i])
        })
};

(: the commit date of one file of a package :)
declare %private function lm:file-date($root as xs:string, $path as xs:string) as xs:dateTime? {
    let $entry := $root || "/.last-modified/" || $path
    return
        if (doc-available($entry)) then
            doc($entry)/last-modified[. castable as xs:dateTime] ! xs:dateTime(.)
        else
            ()
};

(:~
 : The latest commit date of the files in a collection of a package: its
 : folder entry (.folder.xml), which ci-actions' rollup option keeps with
 : the date of the latest commit that changed or deleted a file below it,
 : or else the latest of all the entries below it, which for a large FRUS
 : volume means reading over 2,000 documents.
 :)
declare %private function lm:collection-date($root as xs:string, $path as xs:string) as xs:dateTime? {
    let $entries := $root || "/.last-modified/" || $path
    let $folder := $entries || "/.folder.xml"
    return
        if (doc-available($folder)) then
            doc($folder)/last-modified[. castable as xs:dateTime] ! xs:dateTime(.)
        else if (xmldb:collection-available($entries)) then
            max(collection($entries)/last-modified[. castable as xs:dateTime] ! xs:dateTime(.))
        else
            ()
};

declare %private function lm:if-modified-since() as xs:dateTime? {
    let $header := request:get-header("If-Modified-Since")
    return
        if (empty($header)) then () else try { parse-ietf-date($header) } catch * { () }
};

declare function lm:http-date($dateTime as xs:dateTime) as xs:string {
    $dateTime
    => adjust-dateTime-to-timezone(xs:dayTimeDuration("PT0H"))
    => format-dateTime("[FNn,*-3], [D01] [MNn,*-3] [Y0001] [H01]:[m01]:[s01] GMT", "en", (), ())
};
