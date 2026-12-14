xquery version "3.1";

(:~
 : Cross-collection full-text search (OP#1102): the Lucene query/facet
 : pipeline, sort, cache, pagination, and per-type result rendering ported
 : from hsg-shell's modules/search.xqm, adapted to this app's plain-XQuery
 : template-function style (no eXist html-templating %templates:* annotations
 : -- jinks templates call these directly as [[ srch:whatever($context) ]]).
 :
 : FRUS is queried from the frus-tei package's volumes (/db/apps/frus-tei/data),
 : NOT hsg-shell's full /db/apps/frus/volumes: hsg-jinks's own
 : historicaldocuments routes only ever render frus-tei, so a FRUS hit must
 : point somewhere this app can actually serve. Whatever volumes the installed
 : frus-tei package carries, search picks them up -- the collection path below
 : is a single named constant, not repeated per query site.
 :
 : Known, deliberate simplifications versus hsg-shell (documented rather than
 : silently dropped):
 :  - tei:div hit TITLES use the division's own head text only, not hsg-shell's
 :    richer "Section Heading (Document Heading)" built from $config:PUBLICATIONS
 :    -- that per-publication select-section/select-document map has no
 :    equivalent in hsg-jinks yet (each section owns its own narrow slice).
 :  - tei:div/tei:body hit HREFs trust the already-indexed hsg-url Lucene
 :    field directly (confirmed live to already target the current hsg-jinks
 :    URL scheme for every non-FRUS section)
 :    instead of hsg-shell's per-publication html-href() call.
 :  - KWIC summaries are not first trimmed to N matches before summarizing
 :    (hsg-shell's search:trim-matches/milestone-chunk) -- a heavily-matched
 :    hit is summarized in full, then only the first five snippets are shown
 :    (OP#1420: each is held to one line on the result card).
 :  - hsg-shell's unused MAX_HITS_SHOWN cap/message, the hardcoded facet-count
 :    badge, and the frus DISPLAY entry's dead absolute-URL branch are not
 :    ported (dead code in the source, not a feature).
 :)
module namespace srch = "https://history.state.gov/ns/templates/search";

import module namespace cache = "http://exist-db.org/xquery/cache" at "java:org.exist.xquery.modules.cache.CacheModule";
import module namespace page = "http://teipublisher.com/ns/templates/page" at "page.xqm";
import module namespace fd = "http://history.state.gov/ns/site/hsg/frus-dates" at "../frus-dates.xqm";
import module namespace ext = "http://history.state.gov/ns/frus/odd-ext" at "../frus-ext.xqm";
import module namespace hsg = "https://history.state.gov/ns/templates/hsg" at "hsg.xqm";

declare namespace tei = "http://www.tei-c.org/ns/1.0";
declare namespace vector = "http://exist-db.org/xquery/vector";

(:~ FRUS data collection this app actually renders -- see module doc above. :)
declare variable $srch:FRUS_COL as xs:string := "/db/apps/frus-tei/data";

(:~ frus-tei's division types for divisions not yet published: placeholders
 : in volumes still being released, such as "[This document will be
 : published once its chapter has been cleared…]". Search leaves them out. :)
declare variable $srch:FRUS_PENDING_TYPES as xs:string+ := ("document-pending", "chapter-pending", "section-pending");

(:~ Id of the one GET form (the keyword box) that the results sidebar's
 : controls and the Sort by select all belong to, so a new keyword search
 : keeps the filters and sort, and Apply filters keeps the keyword. :)
declare variable $srch:FORM_ID as xs:string := "hsg-search";

(:~ The cache of recent searches' results, one entry per search, each dropped
 : five minutes after it was last read. cache:create leaves a cache that
 : already exists as it is, so pre-install.xql destroys this one: the first
 : search after each install creates it with $srch:CACHE_CONFIG. :)
declare variable $srch:CACHE as xs:string := "hsg-search";

(:~ Each volume's label and full title for the Volumes filter (OP#1442),
 : kept until the next install, which drops the cache (pre-install.xql): they
 : only change when the data does, and looking them up on every view cost
 : about 1.5 ms a volume, a second for a broad search's 690 volumes. :)
declare variable $srch:VOLUME_CACHE as xs:string := "hsg-volume-titles";
declare variable $srch:VOLUME_CACHE_CONFIG as map(*) := map { "maximumSize": 5000 };

(:~ How many volumes the Volumes filter lists before "more volumes" (OP#1442),
 : besides the ones already ticked. :)
declare variable $srch:VOLUMES_SHOWN as xs:integer := 5;

(:~ Request attribute with the time the request's first srch:results call took. :)
declare variable $srch:TOOK_ATTR as xs:string := "hsg-search-took";

(:~ Request attribute that keeps a hybrid search's entry for the rest of the
 : request, in place of $srch:CACHE (see srch:results). :)
declare variable $srch:ENTRY_ATTR as xs:string := "hsg-search-entry";

(:~ The most years, months or days a timeline pick may take in (srch:timeline-dates). :)
declare variable $srch:TIMELINE_MAX_BINS as xs:integer := 500;
declare variable $srch:CACHE_CONFIG as map(*) := map {
    "expireAfterAccess": 300000,
    "maximumSize": 1000
};

(:~ Hybrid / vector search (FRUS pilot). Local ONNX model shipped with
 : duncdrum/existdb:experimental. k = KNN pool size before RRF fuse. :)
declare variable $srch:EMBED_MODEL as xs:string := "all-MiniLM-L6-v2";
declare variable $srch:VECTOR_K as xs:integer := 50;

(:~ The fewest dots (srch:meaning-dots) a meaning match needs to be listed
 : when the search doesn't say: 4, a similarity of 0.80 or more. Below it,
 : on "nuclear accident in Ukraine", are mostly documents with nothing to do
 : with Chernobyl. Results the keywords find too are listed whatever their
 : meaning score. :)
declare variable $srch:STRENGTH_DEFAULT as xs:integer := 4;

(:~ The fewest Keywords dots (srch:keyword-dots) a keyword match needs to be
 : listed when the search doesn't say: 1, every keyword match. Unlike the
 : meaning strength, which measures every search on one scale, the Keywords
 : dots compare a match with the best keyword match of the same search, so
 : a higher setting keeps the strongest part of any search, however strong
 : its best match is. :)
declare variable $srch:KEYWORD_STRENGTH_DEFAULT as xs:integer := 1;
declare variable $srch:RRF_K as xs:integer := 60;

declare variable $srch:ft-query-options as map(*) := map {
    "default-operator": "and",
    "phrase-slop": 0,
    "leading-wildcard": "no",
    "filter-rewrite": "yes"
};

(:~ The stemmed copy of hsg-fulltext (English, Porter), searched when the
 : reader ticks "match word forms". Every data package defines it beside
 : hsg-fulltext; a collection whose installed config predates it simply
 : contributes its exact matches. :)
declare variable $srch:STEMMED_FIELD as xs:string := "hsg-fulltext-stemmed";

(:~ The sensitive copies of hsg-fulltext, one per combination of the "match
 : case" and "match punctuation" options: cased keeps case, punct keeps
 : punctuation inside words (S/S, F-16), literal keeps both. :)
declare variable $srch:CASED_FIELD as xs:string := "hsg-fulltext-cased";
declare variable $srch:PUNCT_FIELD as xs:string := "hsg-fulltext-punct";
declare variable $srch:LITERAL_FIELD as xs:string := "hsg-fulltext-literal";

(:~ The field one search uses, from its match options. Word forms don't
 : combine with either sensitivity (stemming lowercases and drops
 : punctuation), so srch:read-params turns stem off when either is on. :)
declare function srch:match-field($match as map(*)) as xs:string {
    if ($match?case and $match?punct) then $srch:LITERAL_FIELD
    else if ($match?case) then $srch:CASED_FIELD
    else if ($match?punct) then $srch:PUNCT_FIELD
    else if ($match?stem) then $srch:STEMMED_FIELD
    else "hsg-fulltext"
};

(:~ Lucene chars not exposed as search features -- escaped so they search
 : literally rather than altering the query or raising a parse error. The
 : documented operators (" + - ( ) * ? ~, AND/OR/NOT) are intentionally absent. :)
declare variable $srch:UNSUPPORTED-LUCENE-CHARS as xs:string := "[/\\!:\^\[\]{}]";

(:~ Maps a search-scope checkbox id to hsg-publication facet value(s). :)
declare variable $srch:SECTIONS as map(*) := map {
    "documents": "frus",
    "department": ("short-history", "people", "buildings", "views-from-the-embassy", "pocom", "visits", "travels"),
    "retired": ("milestones", "education"),
    "countries": ("countries-articles", "archives"),
    "conferences": "conferences",
    "frus-history": ("frus-history-articles", "frus-history-documents", "frus-history-monograph"),
    "about": ("hac", "faq")
};

(:~ The searched collections and the hsg-publication values their indexes
 : carry (each data package's collection.xconf). A collection none of whose
 : publications is in scope cannot contribute a hit, so it is not resolved:
 : collection() over frus-tei's 22k subcollections costs more than the
 : Lucene lookup itself. :)
declare variable $srch:COLLECTIONS as map(*) := map {
    "/db/apps/other-publications": ("buildings", "education", "faq", "people", "short-history", "vietnam-guide", "views-from-the-embassy"),
    "/db/apps/conferences": "conferences",
    "/db/apps/hac": "hac",
    $srch:FRUS_COL: "frus",
    "/db/apps/frus-history/articles": "frus-history-articles",
    "/db/apps/frus-history/documents": "frus-history-documents",
    "/db/apps/frus-history/monograph": "frus-history-monograph",
    "/db/apps/rdcr": "countries-articles",
    "/db/apps/wwdai": "archives",
    "/db/apps/pocom/people": "pocom",
    "/db/apps/travels": "travels",
    "/db/apps/visits": "visits",
    "/db/apps/milestones": "milestones"
};

(:~ The 7 landing-page / filter-sidebar section checkboxes. :)
declare function srch:sections() as map(*)* {
    (
        map { "id": "documents", "label": "Historical Documents" },
        map { "id": "department", "label": "Department History" },
        map { "id": "countries", "label": "Countries" },
        map { "id": "conferences", "label": "Conferences" },
        map { "id": "frus-history", "label": "History of the Foreign Relations Series" },
        map { "id": "about", "label": "About (FAQ, Advisory Committee Minutes)" },
        map { "id": "retired", "label": "Retired Resources (Milestones)" }
    )
};

(: ============== query construction ============== :)

declare %private function srch:escape-unsupported-characters($query as xs:string?) as xs:string? {
    if (exists($query)) then
        replace($query, "(" || $srch:UNSUPPORTED-LUCENE-CHARS || ")", "\\$1")
    else
        ()
};

(:~
 : The marker of a syntax error from Lucene's query parser, in the error
 : description eXist raises when ft:query cannot parse the query string: an
 : unbalanced quote or parenthesis, or AND, OR or NOT with no word on one
 : side. The escaping above does not cover these, since quotes, parentheses
 : and the operators are search features.
 :)
declare variable $srch:LUCENE-SYNTAX-ERROR := "Syntax error in Lucene query string";

declare %private function srch:prepare-query($sections as xs:string*, $volumeIds as xs:string*,
        $query as xs:string?, $rangeStart as xs:dateTime?, $rangeEnd as xs:dateTime?, $match as map(*)) as map(*) {
    let $category := $sections[not(. = ("", "entire-site"))]
    let $publication :=
        for $section in $category
        return $srch:SECTIONS?($section)
    let $dateCapable := count($category) eq 1 and $category = "documents"
    let $escaped := srch:escape-unsupported-characters($query)
    (: Word forms: the stemmed field, or the exact one. The exact branch keeps
       wildcard terms working, since a prefix such as negotiat* is not a
       prefix of the stem "negoti", and it can only add exact matches. :)
    let $field := srch:match-field($match)
    let $fulltextQuery :=
        if (empty($query)) then
            ()
        else if ($field eq $srch:STEMMED_FIELD) then
            "(" || $srch:STEMMED_FIELD || ":(" || $escaped || ") OR hsg-fulltext:(" || $escaped || ")) "
        else
            $field || ":(" || $escaped || ") "
    (: lower-case: the index analyzer lower-cases the stored date strings
     : (the "T"), and eXist 7 dropped the AnalyzingQueryParser that used to
     : apply the same analysis to range endpoints on the query side; an
     : upper-case "T" in the endpoints silently matches nothing (OP#1316). :)
    let $rangeStartStr := lower-case(translate(string($rangeStart), ':-', ''))
    let $rangeEndStr := lower-case(translate(string($rangeEnd), ':-', ''))
    let $dateQuery :=
        if (exists($rangeStart)) then
            "frus-search-date-min:[" || $rangeStartStr || " TO " || $rangeEndStr || "] AND frus-search-date-max:[" || $rangeStartStr || " TO " || $rangeEndStr || "]"
        else
            ()
    let $queryString := if (exists($fulltextQuery) or exists($dateQuery)) then string-join(($fulltextQuery, $dateQuery), " AND ") else ()
    let $facets := map:merge((
        if (exists($category)) then map { "hsg-category": $category } else (),
        if (exists($publication)) then map { "hsg-publication": $publication } else (),
        if ($dateCapable and exists($volumeIds)) then map { "frus-volume-id": $volumeIds } else ()
    ))
    return map {
        "fields": map { "fields": ("hsg-date-min", "hsg-fulltext", "hsg-url", "frus-search-date-min", "frus-search-date-max") },
        "facets": map { "facets": $facets },
        "query-string": $queryString,
        (: the date clause on its own, for the vector leg's filter-query :)
        "date-query": $dateQuery,
        (: every collection for the entire site; for a section filter only
           those indexing one of its publications, none for an unknown one :)
        "collections":
            if (empty($category)) then map:keys($srch:COLLECTIONS)
            else map:keys($srch:COLLECTIONS)[$srch:COLLECTIONS(.) = $publication]
    }
};

(:~
 : A query narrowed to the dates picked on the timeline: a drill-down on
 : frus-tei's hierarchical date facet, the day of each FRUS division's
 : earliest date, so a bar finds exactly the hits it counted, a division
 : spanning several days on its first, where the start and end date filter
 : wants both of a division's dates in the range. The drill-down is an
 : array with one member per date, each the sequence of its year, month
 : and day, as the jinks base10 profile's query:parse-date builds it: a
 : member given as an array instead drills down on its first item alone.
 : Only FRUS has the facet, so the drill-down is kept apart from the
 : search's own facets ("frus-date-facet") and joined to the FRUS options
 : alone (srch:frus-role-options): with other sections searched too, their
 : hits are not narrowed by the dates.
 :)
declare %private function srch:with-dates($queryConf as map(*), $dates as xs:string*) as map(*) {
    if (empty($dates)) then
        $queryConf
    else
        map:put($queryConf, "frus-date-facet",
            map { "date": array:join(for $date in $dates return [tokenize($date, "-")]) })
        => map:put("dates", $dates)
};

(:~ Resolves each collection in scope once, for both legs. The legs bind a
 : value with let before the path: passed as a function parameter, or read
 : as $docs($uri)//..., ft:query-vector falls back to one KNN search per
 : document and returns every division. :)
declare %private function srch:searched-collections($uris as xs:string*) as map(*) {
    map:merge(for $uri in $uris return map:entry($uri, collection($uri)))
};

(:~ ft:query options for FRUS division files with the given search role
 : ("leaf" or "container", frus-tei's frus-search-role facet), on top of the
 : search's own facets. :)
(:~ The FRUS division files not yet published, from the frus-division-type
 : facet: an index lookup, with no file read (2 ms for the 632 on a test
 : instance). frus-tei gives these files no search role, so once its index
 : is rebuilt the role facet already leaves them out; this keeps them out of
 : an index built before that. :)
declare %private function srch:frus-pending($frus as node()*) as element()* {
    $frus//tei:TEI[ft:query(., (), map { "facets": map { "frus-division-type": $srch:FRUS_PENDING_TYPES } })]
};

declare %private function srch:frus-role-options($queryConfig as map(*), $role as xs:string) as map(*) {
    map:merge(($srch:ft-query-options,
        map { "facets": map:merge(($queryConfig?facets?facets, $queryConfig?("frus-date-facet"), map { "frus-search-role": $role })) }))
};

declare %private function srch:query-sections($queryConfig as map(*), $docs as map(*)) as element()* {
    let $queryString := $queryConfig?query-string
    let $queryOptions := map:merge(($srch:ft-query-options, $queryConfig?fields, $queryConfig?facets))
    (: frus omits ?fields, same limitation-driven exception hsg-shell carried
       for large result sets. Its results are the leaf divisions
       (frus-search-role "leaf"); divisions that include others are rolled
       up above the results instead (srch:title-rollups), and tables of
       contents have no role, so neither shows them. :)
    let $frusQueryOptions := srch:frus-role-options($queryConfig, "leaf")
    let $otherPublications := $docs("/db/apps/other-publications")
    let $conferences := $docs("/db/apps/conferences")
    let $hac := $docs("/db/apps/hac")
    let $frus := $docs($srch:FRUS_COL)
    let $frusHistoryArticles := $docs("/db/apps/frus-history/articles")
    let $frusHistoryDocuments := $docs("/db/apps/frus-history/documents")
    let $frusHistoryMonograph := $docs("/db/apps/frus-history/monograph")
    let $rdcr := $docs("/db/apps/rdcr")
    let $wwdai := $docs("/db/apps/wwdai")
    let $pocom := $docs("/db/apps/pocom/people")
    let $travels := $docs("/db/apps/travels")
    let $visits := $docs("/db/apps/visits")
    let $milestones := $docs("/db/apps/milestones")
    return (
        $otherPublications//tei:div[ft:query(., $queryString, $queryOptions)],
        $otherPublications//tei:body[ft:query(., $queryString, $queryOptions)],
        $conferences//tei:div[ft:query(., $queryString, $queryOptions)],
        $hac//tei:div[ft:query(., $queryString, $queryOptions)],
        (: FRUS is indexed at each division file's tei:TEI (frus-tei's
           collection.xconf): a hit stands for the file's one division,
           with its footnotes. A file without a division (a volume's root
           file) has no search role, so the role facet leaves it out. :)
        $frus//tei:TEI[ft:query(., $queryString, $frusQueryOptions)] except srch:frus-pending($frus),
        $frusHistoryArticles//tei:body[ft:query(., $queryString, $queryOptions)],
        $frusHistoryDocuments//tei:body[ft:query(., $queryString, $queryOptions)],
        $frusHistoryMonograph//tei:div[ft:query(., $queryString, $queryOptions)],
        $rdcr//tei:body[ft:query(., $queryString, $queryOptions)],
        $wwdai//tei:body[ft:query(., $queryString, $queryOptions)],
        $pocom//persName[ft:query(., $queryString, $queryOptions)],
        $travels//trips[ft:query(., $queryString, $queryOptions)],
        $visits//visit[ft:query(., $queryString, $queryOptions)],
        $milestones//tei:div[ft:query(., $queryString, $queryOptions)]
    )
};

declare %private function srch:sort($hits as element()*, $sortBy as xs:string) as element()* {
    switch ($sortBy)
        case "date-asc" return
            for $hit in $hits
            order by ft:binary-field($hit, "hsg-date-min", "xs:dateTime") ascending empty greatest, ft:score($hit) descending
            return $hit
        case "date-desc" return
            for $hit in $hits
            order by ft:binary-field($hit, "hsg-date-min", "xs:dateTime") descending empty least, ft:score($hit) descending
            return $hit
        default return
            for $hit in $hits
            order by ft:score($hit) descending
            return $hit
};

(:~ A date with its time of day, if it has one and the date is a full day (srch:date-range). :)
declare %private function srch:with-time($date as xs:string, $time as xs:string?) as xs:string {
    if ($time and matches($date, "^\d{4}-\d{2}-\d{2}$")) then $date || "T" || $time else $date
};

(:~ US Eastern, hard-coded -- see frus-dates.xqm.
 : A time only narrows a full date (YYYY-MM-DD): appended to a year or a
 : year-month it makes an invalid dateTime and the whole date filter was
 : silently dropped, so it is ignored there (OP#1432). :)
declare %private function srch:date-range($startDate as xs:string?, $endDate as xs:string?,
        $startTime as xs:string?, $endTime as xs:string?) as map(*) {
    let $timezone := xs:dayTimeDuration("-PT5H")
    let $rangeStart :=
        if ($startDate) then fd:normalize-low(srch:with-time($startDate, $startTime), $timezone) else ()
    let $rangeEnd :=
        if ($endDate) then fd:normalize-high(srch:with-time($endDate, $endTime), $timezone)
        else if ($startDate) then fd:normalize-high($startDate, $timezone)
        else ()
    return map { "start": $rangeStart, "end": $rangeEnd }
};


(: ============== hybrid / vector ============== :)

(:~ Score is read inside the leg. A later ft:query-vector must not be the
 : thing that decides which nodes survive. :)
declare %private function srch:scored-vector-hits($nodes as element()*) as map(*)* {
    for $hit in $nodes
    return map { "node": $hit, "score": ft:score($hit), "id": generate-id($hit) }
};

(:~ KNN over collections that define hsg-embedding. Packages without the
 : vector-field contribute nothing (caught). The options map is the fourth
 : argument of ft:query-vector; this image atomizes a map passed as k and
 : the leg then fails. It also ignores numeric top-k and does not return
 : hits in score order, so each leg is scored explicitly, the legs are
 : merged by score, and the pool is cut to VECTOR_K. That keeps a later
 : collection from being dropped because an earlier one filled the pool,
 : and it keeps the nearest hit when it is not among the first VECTOR_K
 : nodes in document order.
 : A date range is passed as filter-query, which Lucene applies inside the
 : KNN search, so the VECTOR_K nearest hits are all within the range. Left
 : out, the vector leg ignored the range: a 1985-only search returned 50
 : nearest hits from any year. Collections without the frus-search-date
 : fields then contribute nothing, as on the keyword leg. :)
declare %private function srch:query-vector-sections($queryConf as map(*), $q as xs:string, $docs as map(*)) as map(*)* {
    if (normalize-space($q) eq "") then
        ()
    else
        try {
            let $vec := vector:embed($q, $srch:EMBED_MODEL)
            let $dateFilter := $queryConf?("date-query")
            (: the dates picked on the timeline are not a filter of the KNN
               search: filtered, it would find the VECTOR_K nearest within
               them, hits the bar never counted. The nearest are found as for
               the search without them, and those outside them dropped. :)
            let $facets := map:remove($queryConf?facets?facets, "date")
            let $opts := map:merge((
                $srch:ft-query-options,
                map { "facets": $facets },
                if (exists($dateFilter)) then map { "filter-query": $dateFilter } else ()
            ))
            (: FRUS lists leaf divisions only, as the keyword leg does. map:put,
               since map:merge keeps the first "facets" entry, from $opts :)
            let $frusOpts := map:put($opts, "facets", map:merge(($facets, map { "frus-search-role": "leaf" })))
            let $otherPublications := $docs("/db/apps/other-publications")
            let $conferences := $docs("/db/apps/conferences")
            let $hac := $docs("/db/apps/hac")
            let $frus := $docs($srch:FRUS_COL)
            let $frusPending := srch:frus-pending($frus)
            let $frusHistoryArticles := $docs("/db/apps/frus-history/articles")
            let $frusHistoryDocuments := $docs("/db/apps/frus-history/documents")
            let $frusHistoryMonograph := $docs("/db/apps/frus-history/monograph")
            let $rdcr := $docs("/db/apps/rdcr")
            let $wwdai := $docs("/db/apps/wwdai")
            let $pocom := $docs("/db/apps/pocom/people")
            let $travels := $docs("/db/apps/travels")
            let $visits := $docs("/db/apps/visits")
            let $milestones := $docs("/db/apps/milestones")
            let $scored := (
                try { srch:scored-vector-hits($otherPublications//tei:div[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($otherPublications//tei:body[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($conferences//tei:div[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($hac//tei:div[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($frus//tei:TEI[ft:query-vector(., $vec, $srch:VECTOR_K, $frusOpts)])[empty(.?node intersect $frusPending)] } catch * { () },
                try { srch:scored-vector-hits($frusHistoryArticles//tei:body[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($frusHistoryDocuments//tei:body[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($frusHistoryMonograph//tei:div[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($rdcr//tei:body[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($wwdai//tei:body[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($pocom//persName[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($travels//trips[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($visits//visit[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () },
                try { srch:scored-vector-hits($milestones//tei:div[ft:query-vector(., $vec, $srch:VECTOR_K, $opts)]) } catch * { () }
            )
            (: rows, not bare nodes: the result cards show each hit's
               meaning similarity, which a later ft:score on the node
               can't tell apart from a keyword score :)
            let $ranked :=
                for $row in $scored
                order by $row?score descending empty least, $row?id
                return $row
            let $nearest := subsequence($ranked, 1, $srch:VECTOR_K)
            return
                if (exists($queryConf?dates)) then
                    (: the dates narrow the FRUS hits alone, as on the keyword
                       leg: other sections' hits are kept :)
                    for $row in $nearest
                    let $hit := $row?node
                    let $frus := $hit instance of element(tei:TEI) and starts-with(base-uri($hit), $srch:FRUS_COL)
                    where not($frus) or (some $date in $queryConf?dates satisfies starts-with(srch:timeline-day($hit), $date))
                    return $row
                else
                    $nearest
        } catch * {
            ()
        }
};

(:~ Reciprocal Rank Fusion of two hit sequences (Lucene + vector). Both
 : must already be in relevance order: a hit's rank is its position. Ranks
 : and nodes are looked up in maps built once per call; the earlier version
 : rescanned both sequences for every hit, which took 13.9 s for 6,221
 : keyword hits (51 ms this way, same order). :)
declare %private function srch:fuse-rrf($lucene as element()*, $vector as element()*) as map(*) {
    let $lRank := map:merge(for $hit at $i in $lucene return map:entry(generate-id($hit), $i), map { "duplicates": "use-first" })
    let $vRank := map:merge(for $hit at $i in $vector return map:entry(generate-id($hit), $i), map { "duplicates": "use-first" })
    let $nodes := map:merge(for $hit in ($lucene, $vector) return map:entry(generate-id($hit), $hit), map { "duplicates": "use-first" })
    let $fused :=
        for $id in distinct-values(($lucene, $vector) ! generate-id(.))
        let $score :=
            (if (map:contains($lRank, $id)) then 1 div ($srch:RRF_K + $lRank($id)) else 0)
            + (if (map:contains($vRank, $id)) then 1 div ($srch:RRF_K + $vRank($id)) else 0)
        order by $score descending
        return $nodes($id)
    (: a vector hit the keyword leg found too: its card shows both scores.
       $nodes keeps the keyword leg's node for it, so ft:score reads the
       keyword score there :)
    let $both := map:merge(map:keys($vRank)[map:contains($lRank, .)] ! map:entry(., true()))
    return map { "hits": $fused, "both": $both }
};

(: ============== cached hit computation ============== :)

(:~ Whether a checkbox parameter is "yes" (srch:read-params). :)
declare %private function srch:yes($context as map(*), $name as xs:string) as xs:boolean {
    normalize-space(page:parameter($context, $name, "")) eq "yes"
};

(:~
 : The dates picked on the timeline, from its parameter: a year, month or day
 : (1962, 1962-10, 1962-10-22), or a run of them as an ISO 8601 interval of
 : two of the same kind (1959/1960, 1962-10/1963-02), every year, month or day
 : of the run. The date facet's drill-down takes them one by one. Anything
 : else, a backward interval, or a run of more than $srch:TIMELINE_MAX_BINS,
 : is no pick at all. A ";"-separated list is not read: the proxy in front of
 : the site takes a ";" in a request as invalid.
 :)
declare %private function srch:timeline-dates($param as xs:string?) as xs:string* {
    let $ends := tokenize(normalize-space($param), "/")
    let $first := $ends[1]
    let $last := ($ends[2], $first)[1]
    let $kind := string-length($first)
    return
        if (count($ends) gt 2 or not(matches($first, "^\d{4}(-\d{2}(-\d{2})?)?$"))
            or string-length($last) ne $kind or not(matches($last, "^\d{4}(-\d{2}(-\d{2})?)?$"))) then
            ()
        else
            let $dates :=
                switch ($kind)
                case 4 return
                    (xs:integer($first) to xs:integer($last)) ! format-number(., "0000")
                case 7 return
                    for $i in (srch:month-index($first) to srch:month-index($last))
                    return format-number($i idiv 12, "0000") || "-" || format-number($i mod 12 + 1, "00")
                default return
                    try {
                        let $from := xs:date($first)
                        let $days := days-from-duration(xs:date($last) - $from)
                        for $i in 0 to min(($days, $srch:TIMELINE_MAX_BINS))
                        return string($from + xs:dayTimeDuration("P" || $i || "D"))
                    } catch * { () }
            return
                if (empty($dates) or count($dates) gt $srch:TIMELINE_MAX_BINS) then () else $dates
};

(:~ A year-month's months since year 0 (srch:timeline-dates). :)
declare %private function srch:month-index($month as xs:string) as xs:integer {
    xs:integer(substring($month, 1, 4)) * 12 + xs:integer(substring($month, 6, 2)) - 1
};

(:~ The timeline parameter for the picked dates: the date, or the first and
 : last as an interval (srch:timeline-dates). :)
declare %private function srch:timeline-param($dates as xs:string+) as xs:string {
    let $sorted := sort($dates)
    return
        if (count($sorted) eq 1) then $sorted
        else $sorted[1] || "/" || $sorted[last()]
};

declare %private function srch:read-params($context as map(*)) as map(*) {
    let $q := normalize-space(page:parameter($context, "q", ()))[. ne ""]
    let $within := request:get-parameter("within", ())
    let $volumeId := request:get-parameter("volume-id", ())
    let $startDate := page:parameter($context, "start-date", ())
    let $endDate := page:parameter($context, "end-date", ())
    let $startTime := page:parameter($context, "start-time", ())
    let $endTime := page:parameter($context, "end-time", ())
    (: the dates picked on the timeline (srch:timeline-dates) :)
    let $dates := srch:timeline-dates(request:get-parameter("timeline", ())[1])
    let $sortByParam := page:parameter($context, "sort-by", ())
    let $orderBy := page:parameter($context, "order-by", ())
    let $start := xs:integer((page:parameter($context, "start", "1"), "1")[1])
    let $perPage := xs:integer((page:parameter($context, "per-page", "10"), "10")[1])
    let $sortBy :=
        if (not($q) and $sortByParam eq "relevance") then "date-asc"
        else if ($orderBy eq "date") then "date-asc"
        else if (not($sortByParam)) then "relevance"
        else $sortByParam
    let $section :=
        if (empty($within)) then
            if ($startDate or $volumeId or exists($dates)) then "documents" else "entire-site"
        else
            $within
    let $modeParam := normalize-space(page:parameter($context, "mode", "keyword"))
    let $mode := if ($modeParam eq "hybrid") then "hybrid" else "keyword"
    let $case := srch:yes($context, "case")
    let $punct := srch:yes($context, "punct")
    (: the fewest dots a meaning match needs to be listed, 1 to 5
       (srch:meaning-dots); $srch:STRENGTH_DEFAULT when absent or unreadable :)
    let $strengthParam := normalize-space(page:parameter($context, "meaning-strength", ""))
    let $strength := if (matches($strengthParam, "^[1-5]$")) then xs:integer($strengthParam) else $srch:STRENGTH_DEFAULT
    (: the fewest Keywords dots a keyword match needs to be listed, 1 to 5
       (srch:keyword-dots), in either method :)
    let $keywordStrength := srch:keyword-strength-param($context)
    return map {
        "q": $q, "within": $section, "volume-id": $volumeId,
        "start-date": $startDate, "end-date": $endDate,
        "start-time": $startTime, "end-time": $endTime, "dates": $dates,
        "sort-by": $sortBy, "start": $start, "per-page": $perPage,
        "mode": $mode, "strength": $strength, "keyword-strength": $keywordStrength,
        "match": map { "stem": srch:yes($context, "stem") and not($case or $punct), "case": $case, "punct": $punct }
    }
};

(:~
 : The hits of a search in the order $sortBy asks for. Relevance for hybrid is
 : the RRF order: re-sorting by ft:score puts Lucene scores (about 5) ahead of
 : vector scores (about 1) and the fused order disappears.
 :)
declare %private function srch:order($hits as element()*, $sortBy as xs:string, $fused as xs:boolean) as element()* {
    if ($fused and $sortBy eq "relevance") then
        $hits
    else
        srch:sort($hits, $sortBy)
};

(:~
 : Full hit computation, cached in $srch:CACHE under a hash of the normalized
 : parameter set (same technique as hsg-shell). The sort order is not part of
 : the key: an entry keeps the hits as the search found them, plus each order
 : a page has asked for, so changing the sort only sorts again. Safe to call
 : from several independent template functions in the same request: the cache
 : absorbs repeat lookups after the first.
 :
 : A hybrid search is not cached across requests, only kept for the rest of
 : the request ($srch:ENTRY_ATTR). Each meaning hit's match holds the vector
 : search's Lucene query, whose filter holds the whole node set the search
 : looked among: on the full corpus about 180 MB a search, against about
 : 8 MB for a keyword search, and the cache is limited by count, not size. So
 : paging, sorting or changing the strength of a hybrid search runs it again.
 :)
declare %private function srch:results($context as map(*)) as map(*) {
    (: "took" is the time the search took: this request's, or for a search
       served from the cache, the time it took when it ran :)
    let $started := util:system-time()
    let $p := srch:read-params($context)
    let $sortBy := $p?("sort-by")
    let $normalized := string-join(
        let $params := map { "q": $p?q, "within": $p?within, "volume-id": $p?("volume-id"), "start-date": $p?("start-date"), "end-date": $p?("end-date"), "start-time": $p?("start-time"), "end-time": $p?("end-time"), "dates": $p?dates, "mode": $p?mode, "match": srch:match-field($p?match) }
        for $key in map:keys($params)
        let $val := $params($key) ! normalize-space(.)[. ne ""]
        order by $key
        return $key || "=" || string-join(sort($val), ";"),
        "&amp;"
    )
    let $queryId := util:hash($normalized, "sha1")
    let $hybrid := $p?mode eq "hybrid" and exists($p?q)
    let $entryAttr := $srch:ENTRY_ATTR || "-" || $queryId
    (: returns false, and changes nothing, once the cache exists :)
    let $create := cache:create($srch:CACHE, $srch:CACHE_CONFIG)
    let $cached :=
        if ($hybrid) then
            request:get-attribute($entryAttr)
        else
            cache:get($srch:CACHE, $queryId)
    let $entry :=
        if (exists($cached)) then
            $cached
        else
            let $range := srch:date-range($p?("start-date"), $p?("end-date"), $p?("start-time"), $p?("end-time"))
            let $queryConf := srch:with-dates(srch:prepare-query($p?within, $p?("volume-id"), $p?q, $range?start, $range?end, $p?match), $p?dates)
            let $docs := srch:searched-collections($queryConf?collections)
            (: A query Lucene cannot parse is caught here, from the search
               itself, and reported on the results page (srch:query-unreadable)
               rather than checked up front. Any other failure still reads as
               no keyword hits. :)
            let $keyword :=
                try {
                    map { "hits": srch:query-sections($queryConf, $docs), "unreadable": false() }
                } catch * {
                    map { "hits": (), "unreadable": contains(string($err:description), $srch:LUCENE-SYNTAX-ERROR) }
                }
            let $luceneHits := $keyword?hits
            (: no meaning search either for a query we ask the reader to fix.
               Every meaning match is kept here, however weak: the meaning
               strength is applied as the results are read (srch:listed), so
               it is not part of the cache key and changing it does not run
               the search again. Leaving out the weakest matches does not
               change the fused order of the rest, since they rank last in the
               meaning leg. :)
            let $vectorRows :=
                if ($p?mode eq "hybrid" and exists($p?q) and not($keyword?unreadable)) then
                    srch:query-vector-sections($queryConf, $p?q, $docs)
                else
                    ()
            let $vectorHits := $vectorRows ! .?node
            (: RRF ranks the keyword leg by position, so it goes in by
               ft:score. srch:query-sections returns hits collection by
               collection in document order: unsorted, the best keyword
               match for "famine relief" sat at position 199 of 465. :)
            let $keywordOrder := if (exists($vectorHits)) then srch:sort($luceneHits, "relevance") else ()
            let $fusion :=
                if (exists($vectorHits)) then
                    srch:fuse-rrf($keywordOrder, $vectorHits)
                else
                    map { "hits": $luceneHits, "both": map {} }
            (: one result per page as the site serves it: visits are indexed
               one by one but shown a year to a page (srch:visits-by-year) :)
            let $byYear := srch:visits-by-year($fusion?hits, exists($vectorHits))
            (: each meaning hit's similarity, by node id, and which of them
               the keyword leg found too: a hybrid card says which legs
               found it, and how well (srch:found-by) :)
            let $scores := map {
                "meaning": map:merge($vectorRows ! map:entry(.?id, .?score)),
                "both": $fusion?both
            }
            let $volIds :=
                try { map:keys(ft:facets($luceneHits, "frus-volume-id", ())) }
                catch * { () }
            let $rollups := try { srch:rollups($p, $queryConf, $docs) } catch * { map {} }
            let $dateCounts :=
                if (srch:date-filter-active($p?within)) then
                    srch:timeline-counts($luceneHits, $vectorHits, map:merge($vectorRows ! map:entry(.?id, srch:meaning-dots(.?score))))
                else
                    ()
            return map {
                "id": $queryId, "hits": $byYear?hits, "fused": exists($vectorHits), "orders": map {},
                "visit-years": $byYear?years,
                "results-vol-ids": $volIds, "rollups": $rollups, "date-counts": $dateCounts,
                "scores": $scores,
                (: the strongest keyword score, which the Keywords dots are
                   measured against (srch:keyword-dots): the head of the
                   keyword order the fusion sorts anyway, or in a keyword
                   search the highest score of its hits :)
                "best-keyword-score":
                    if (exists($keywordOrder)) then $keywordOrder[1] ! ft:score(.)
                    else max($luceneHits ! ft:score(.)),
                "unreadable": $keyword?unreadable,
                "range-start": $range?start, "range-end": $range?end, "created": current-dateTime(),
                (: the search's own time, reported again when it is reused :)
                "took": seconds-from-duration(util:system-time() - $started)
            }
    (: The entry comes from the cache, so its maps are read with the lookup
       operator: calling a cached map as a function ($orders($sortBy)) fails in
       eXist when another request uses it at the same time. :)
    let $sorted :=
        if (map:contains($entry?orders, $sortBy)) then
            $entry?orders?($sortBy)
        else
            srch:order($entry?hits, $sortBy, $entry?fused)
    (: store the search, or the order it gained, for the next request, or a
       hybrid search for the rest of this one :)
    let $store :=
        if (map:contains($entry?orders, $sortBy)) then
            ()
        else
            let $stored := map:put($entry, "orders", map:put($entry?orders, $sortBy, $sorted))
            return
                if ($hybrid) then
                    request:set-attribute($entryAttr, $stored)
                else
                    cache:put($srch:CACHE, $queryId, $stored)
    (: the matches strong enough to list (srch:listed): the meaning matches
       with $p?strength dots or more (srch:meaning-dots), as the nearest are
       found whatever their distance, so a search with nothing close in
       meaning would otherwise list its 50 nearest; and the keyword matches
       with $p?keyword-strength Keywords dots or more (srch:keyword-dots) :)
    let $scores := ($entry?scores, map { "meaning": map {}, "both": map {} })[1]
    let $visitYears := ($entry?("visit-years"), map {})[1]
    let $strengths := map {
        "meaning": if ($entry?fused) then $p?strength else 1,
        "keyword": $p?("keyword-strength"),
        "best-keyword-score": $entry?("best-keyword-score")
    }
    let $filtered := $strengths?meaning gt 1 or $strengths?keyword gt 1
    (: a filtered order is kept beside the sort orders, under its sort and
       strengths, so paging through it, or reloading it, filters nothing
       again: scoring every hit of a broad search takes seconds :)
    let $filterKey := $sortBy || "@" || $strengths?keyword || "/" || $strengths?meaning
    let $listed :=
        if (not($filtered)) then
            $sorted
        else if (map:contains($entry?orders, $filterKey)) then
            $entry?orders?($filterKey)
        else
            let $keywordOnly := not($entry?fused) and map:size($visitYears) eq 0
            (: a keyword search's hits by score, best first (srch:keyword-prefix) :)
            let $byScore :=
                if (not($keywordOnly)) then ()
                else if ($sortBy eq "relevance") then $sorted
                else if (map:contains($entry?orders, "relevance")) then $entry?orders?relevance
                else srch:order($entry?hits, "relevance", false())
            let $list :=
                if ($keywordOnly) then
                    let $prefix := srch:keyword-prefix($byScore, $strengths)
                    return
                        if ($sortBy eq "relevance") then $prefix
                        else srch:order($prefix, $sortBy, false())
                else
                    $sorted[srch:listed(., $scores, $strengths, $visitYears)]
            let $orders := map:merge((
                $entry?orders,
                map { $sortBy: $sorted, $filterKey: $list },
                if (exists($byScore)) then map { "relevance": $byScore } else ()
            ))
            let $stored := map:put($entry, "orders", $orders)
            let $keepList :=
                if ($hybrid) then
                    request:set-attribute($entryAttr, $stored)
                else
                    cache:put($srch:CACHE, $queryId, $stored)
            return $list
    let $hitCount := count($listed)
    let $window := subsequence($listed, $p?start, $p?("per-page"))
    (: The page asks for its results several times, and the first call does
       the work: the sidebar's volume filter is rendered before the summary.
       So the first call keeps its time for the others to report. The time
       is the search's own, kept with it in the cache, so the next page,
       another order or a reload report the time it took when it ran: a
       cache lookup takes next to nothing, and used to say "0.000s". :)
    let $took := (
        request:get-attribute($srch:TOOK_ATTR),
        $entry?took,
        seconds-from-duration(util:system-time() - $started)
    )[1]
    let $keep := request:set-attribute($srch:TOOK_ATTR, $took)
    return map:merge((
        $p,
        map {
            "id": $queryId,
            "hits": $window,
            "hit-count": $hitCount,
            "end": $p?start + count($window) - 1,
            "results-vol-ids": $entry?results-vol-ids,
            "took": $took,
            "rollups": $entry?rollups,
            "scores": $scores,
            "best-keyword-score": $entry?("best-keyword-score"),
            "visit-years": $visitYears,
            "unreadable": $entry?unreadable = true(),
            (: the timeline's counts, by date (srch:timeline-counts) :)
            "date-counts": $entry?("date-counts") ! srch:date-counts(., $p?strength),
            "range-start": $entry?("range-start"),
            "range-end": $entry?("range-end")
        }
    ))
};

(:~
 : Whether a hit is listed at the strengths asked for ($strengths: "meaning"
 : and "keyword", each 1 to 5, and the search's "best-keyword-score"): when
 : the keyword search found it with "keyword" Keywords dots or more, or the
 : meaning search found it with "meaning" dots or more. So at the default
 : keyword strength, 1, every keyword match is listed, as before, and a
 : result found both ways is listed when either way is strong enough. A
 : visit stands for its year's page (srch:visits-by-year), which is listed
 : when any of its visits is.
 :)
declare %private function srch:listed($hit as element(), $scores as map(*), $strengths as map(*), $visitYears as map(*)) as xs:boolean {
    let $nodes :=
        if ($hit instance of element(visit)) then
            let $year := $visitYears?(string(year-from-date(xs:date($hit/start-date))))
            return if (exists($year)) then $year else $hit
        else
            $hit
    return
        some $node in $nodes
        satisfies (
            let $id := generate-id($node)
            let $meaning-hit := map:contains($scores?meaning, $id)
            let $keyword-hit := not($meaning-hit) or map:contains($scores?both, $id)
            return
                ($keyword-hit and (
                    $strengths?keyword le 1
                    or srch:keyword-dots(ft:score($node), $strengths?("best-keyword-score")) ge $strengths?keyword
                ))
                or ($meaning-hit and (
                    $strengths?meaning le 1
                    or srch:meaning-dots($scores?meaning?($id)) ge $strengths?meaning
                ))
        )
};

(:~
 : A keyword search's hits listed at $strengths?keyword (srch:listed), from
 : its hits by score, best first ($byScore): its first hits, as far as the
 : last with enough Keywords dots. The end is found by halving, so a broad
 : search reads a score some twenty times, not once a hit, as testing each
 : hit did: 20 to 25 seconds for "state" on the full corpus. Only for a
 : search with neither meaning hits nor visits, which srch:listed handles.
 :)
declare %private function srch:keyword-prefix($byScore as element()*, $strengths as map(*)) as element()* {
    let $best := $strengths?("best-keyword-score")
    let $strongEnough := function ($i as xs:integer) as xs:boolean {
        (srch:keyword-dots(ft:score($byScore[$i]), $best), 0)[1] ge $strengths?keyword
    }
    return subsequence($byScore, 1, srch:count-while($strongEnough, 0, count($byScore)))
};

(:~ The number of leading positions, from $low + 1 to at most $high, for
 : which $test holds, when it holds for a run of positions from the start and
 : for none after: found by halving. :)
declare %private function srch:count-while($test as function(xs:integer) as xs:boolean, $low as xs:integer, $high as xs:integer) as xs:integer {
    if ($low ge $high) then
        $low
    else
        let $mid := ($low + $high + 1) idiv 2
        return
            if ($test($mid)) then srch:count-while($test, $mid, $high)
            else srch:count-while($test, $low, $mid - 1)
};

(:~ The keyword strength a search asks for, 1 to 5: its keyword-strength
 : parameter, else $srch:KEYWORD_STRENGTH_DEFAULT. :)
declare %private function srch:keyword-strength-param($context as map(*)) as xs:integer {
    let $param := normalize-space(page:parameter($context, "keyword-strength", ""))
    return if (matches($param, "^[1-5]$")) then xs:integer($param) else $srch:KEYWORD_STRENGTH_DEFAULT
};

(: ============== title rollups ============== :)

(:~ How many containers the rollup lists, the best matches first. :)
declare variable $srch:ROLLUP-MAX := 100;

(:~ How many semantic matches join the rollup in hybrid mode. A KNN search
 : always returns its k nearest containers, close or not, and its scores
 : don't compare across queries ("china" scores 0.87 against the chapter
 : "Japan"), so only the nearest few are taken. :)
declare variable $srch:ROLLUP-SEMANTIC := 5;

(:~
 : The FRUS hits rolled up above the results instead of listed among them:
 : volumes whose own title matches the keyword ("China, 1973–1976"), and the
 : divisions that include other divisions (frus-search-role "container":
 : most chapters, subchapters and compilations) that match the search, with
 : its match options, volumes and dates. A container's indexed text is its
 : heading and any prose of its own; the divisions it includes are indexed
 : in their own files. In hybrid mode, the nearest containers in meaning
 : ($srch:ROLLUP-SEMANTIC) join the keyword matches, fused the way the
 : results are. Only when the search has
 : a keyword and covers FRUS. Strings only, so the search cache holds no
 : nodes for them.
 :)
declare %private function srch:rollups($p as map(*), $queryConf as map(*), $docs as map(*)) as map(*) {
    let $frus := $docs($srch:FRUS_COL)
    return
        if (normalize-space($p?q) eq "" or empty($frus)) then
            map {}
        else
            let $escaped := srch:escape-unsupported-characters($p?q)
            let $volumes :=
                if (exists($p?("volume-id"))) then ()
                else
                    for $tei in $frus//tei:TEI[ft:query(., "hsg-volume-title:(" || $escaped || ")", $srch:ft-query-options)]
                    (: the title is in each volume's <id>_includes file :)
                    let $id := substring-before($tei/@xml:id, "_includes")
                    where $id ne ""
                    order by $id
                    return map { "id": $id, "title": (hsg:publication-title($id)[. ne ""], $id)[1], "href": "/historicaldocuments/" || $id }
            let $options := map:merge((srch:frus-role-options($queryConf, "container"), map { "fields": "hsg-url" }))
            let $keyword :=
                for $tei in $frus//tei:TEI[ft:query(., $queryConf?query-string, $options)] except srch:frus-pending($frus)
                order by ft:score($tei) descending
                return $tei
            let $semantic :=
                if ($p?mode ne "hybrid") then ()
                else
                    try {
                        let $vec := vector:embed($p?q, $srch:EMBED_MODEL)
                        let $dateFilter := $queryConf?("date-query")
                        let $vOptions := map:merge(($options,
                            if (exists($dateFilter)) then map { "filter-query": $dateFilter } else ()))
                        let $pending := srch:frus-pending($frus)
                        let $ranked :=
                            for $row in srch:scored-vector-hits($frus//tei:TEI[ft:query-vector(., $vec, $srch:ROLLUP-SEMANTIC, $vOptions)])[empty(.?node intersect $pending)]
                            order by $row?score descending empty least
                            return $row?node
                        return subsequence($ranked, 1, $srch:ROLLUP-SEMANTIC)
                    } catch * { () }
            let $containers := if (exists($semantic)) then srch:fuse-rrf($keyword, $semantic)?hits else $keyword
            let $listed :=
                for $tei at $rank in subsequence($containers, 1, $srch:ROLLUP-MAX)
                let $href := (string(ft:field($tei, "hsg-url"))[. ne ""], "/historicaldocuments/" || normalize-space(($tei/tei:teiHeader//tei:bibl[@type = "frus-volume-id"])[1]) || "/" || $tei/tei:text/tei:body/tei:div/@xml:id)[1]
                let $type := replace(string(($tei/tei:teiHeader//tei:bibl[@type = "frus-division-type"])[1]), "-pending$", "")
                return map {
                    "rank": $rank,
                    "volume": tokenize($href, "/")[3],
                    "type": switch ($type) case "toc" return "Contents" default return upper-case(substring($type, 1, 1)) || substring($type, 2),
                    "title": srch:frus-title($tei/tei:text/tei:body/tei:div),
                    "href": $href
                }
            return map { "volumes": array { $volumes }, "containers": array { $listed }, "container-count": count($containers) }
};

(:~ A count with its noun: "1 volume", "1,203 volumes" (srch:title-rollups). :)
declare %private function srch:plural($n as xs:integer, $one as xs:string, $many as xs:string) as xs:string {
    format-number($n, "#,##0") || " " || (if ($n eq 1) then $one else $many)
};

(:~
 : The rollup rows above the results, on their first page, each a
 : disclosure: "3 volumes with "china" in the title" and "14 chapters and
 : sections match "law of the sea"", the latter grouped by volume, the
 : volume with the best match first.
 :)
declare function srch:title-rollups($context as map(*)) as element(div)? {
    let $r := srch:results($context)
    let $volumes := $r?rollups?volumes?*
    let $containers := $r?rollups?containers?*
    let $total := $r?rollups?("container-count")
    let $q := "&#8220;" || $r?q || "&#8221;"
    return
        if ($r?start gt 1 or empty(($volumes, $containers))) then
            ()
        else
            <div class="hsg-rollups">
            {
                if (exists($volumes)) then
                    <details class="hsg-disclosure hsg-rollup">
                        <summary class="hsg-disclosure__summary">{srch:plural(count($volumes), "volume", "volumes") || " with " || $q || " in the title"}</summary>
                        <ul class="usa-list hsg-rollup__list">
                        {
                            for $v in $volumes
                            return <li><a href="{$context?context-path}{$v?href}">{$v?title}</a></li>
                        }
                        </ul>
                    </details>
                else (),
                if (exists($containers)) then
                    (: one bulleted list of volumes, the best match's first, each
                       with its own list of chapters and sections :)
                    <details class="hsg-disclosure hsg-rollup">
                        <summary class="hsg-disclosure__summary">{srch:plural($total, "chapter or section matches", "chapters and sections match") || " " || $q}</summary>
                        {
                            if ($total gt count($containers)) then
                                <p class="hsg-rollup__note">Showing the {count($containers)} best matches.</p>
                            else ()
                        }
                        <ul class="usa-list hsg-rollup__list">
                        {
                            for $c in $containers
                            group by $vol := $c?volume
                            order by min($c?rank)
                            return
                                <li class="hsg-rollup__volume">
                                    <span class="hsg-rollup__volume-title">{(hsg:publication-title($vol)[. ne ""], $vol)[1]}</span>
                                    <ul class="usa-list hsg-rollup__list">
                                    {
                                        for $one in $c
                                        return <li><span class="hsg-rollup__type">{$one?type || ": "}</span><a href="{$context?context-path}{$one?href}">{$one?title}</a></li>
                                    }
                                    </ul>
                                </li>
                        }
                        </ul>
                    </details>
                else ()
            }
            </div>
};

(: ============== timelines ============== :)

(:~
 : The timeline above a Historical Documents search, drawn by TEI
 : Publisher's pb-timeline: the results the page lists, by date. The
 : counts are the search's own, counted while it ran, and come with the
 : page as JSON (search-timeline.js hands them to pb-timeline): no second
 : request, and nothing that depends on the search still being cached, or
 : cached on the server that answers. In hybrid mode those are the keyword and meaning hits
 : together (srch:timeline-counts), each counted once. A
 : picked bar or range narrows the results to its dates, the dates
 : parameter (srch:with-dates, resources/scripts/search-timeline.js). Only FRUS divisions are dated, so
 : the timelines show exactly when the sidebar's Historical Documents
 : filters (Date and Volumes) do: when it is the only section searched
 : (srch:date-filter-active).
 :)
declare function srch:timeline($context as map(*)) as element()? {
    let $r := srch:results($context)
    return
        if ($r?("hit-count") eq 0) then
            ()
        else if (not(srch:date-filter-active($r?within))) then
            (: wherever those filters are off, a search with FRUS hits is
               offered the same search limited to Historical Documents :)
            if (exists($r?("results-vol-ids"))) then
                <p class="hsg-timeline-nudge"><a href="{$context?context-path}/search?{srch:pagination-query-string(map:put(map:remove($r, 'volume-id'), 'within', 'documents'), 1)}">See historical documents in these results on a timeline</a></p>
            else
                ()
        else
            (: The timeline is a disclosure styled like the rollups above it
               (hsg-disclosure), keyboard-operable as it comes, and open at every
               width, phones included. Its pb-timeline
               sits in a template, inserted and loaded only once the
               disclosure is first opened (search-timeline.js): a
               pb-timeline never loaded throws on every mouseup in the page. :)
            (: titled by the keyword, quoted as the rollups quote it; a
               search with none has documents found, not matching :)
            let $q := normalize-space($r?q)
            let $quoted := if ($q ne "") then "&#8220;" || $q || "&#8221;" else ()
            let $title :=
                if (exists($quoted)) then "Timeline of documents matching " || $quoted
                else "Timeline of the documents found"
            (: no dated hit at all: say so rather than offer an empty timeline
               (search-timeline.js says the same if the counts come back empty) :)
            let $counts := ($r?("date-counts")?counts, map {})[1]
            return
            if ($counts instance of map(*) and map:size($counts) eq 0) then
                <p class="hsg-timeline-nudge hsg-timeline-empty">No timeline: none of these results has a date.</p>
            else
            (: the "Showing" label and its clear button only once dates are
               picked (hsg-theme.css): before, they only repeat the
               timeline's own span :)
            <section class="hsg-timelines" aria-label="{$title}">
                <details class="hsg-disclosure hsg-timeline hsg-timeline--results{ if (exists($r?dates)) then ' hsg-timeline--picked' else '' }" open="open">
                    <summary class="hsg-disclosure__summary">{$title}</summary>
                    <template class="hsg-timeline__template">
                        <script type="application/json" class="hsg-timeline__data">{serialize($counts, map { "method": "json" })}</script>
                        <pb-timeline subscribe="hsg-timeline-results"
                            scopes='["D", "M", "Y", "5Y", "10Y"]' max-interval="60">
                        </pb-timeline>
                    </template>
                    <p class="hsg-timeline__hint">Click a bar, or drag across several, to narrow the results to those dates.</p>
                </details>
            </section>
};

(:~ The hits' counts by date at a scope, each hit read one by one
 : (srch:timeline-counts). A named function, not an inline one: an inline
 : function keeps the local variables it can see, the hits among them,
 : after the request. :)
declare %private function srch:read-counts($hits as element()*, $scope as xs:string) as map(*) {
    map:merge(
        for $hit in $hits[self::tei:TEI][starts-with(base-uri(.), $srch:FRUS_COL)]
        let $date := srch:timeline-bin(srch:timeline-day($hit), $scope)
        where $date ne "?"
        group by $date
        return map:entry($date, count($hit))
    )
};

(:~
 : A search's FRUS hits by the day of their earliest date, counted per bar
 : of the timeline: map { "scope": "Y", "M" or "D", "counts": map { date:
 : count } }. pb-timeline takes only YYYY-MM-DD keys, and shows the
 : coarsest scope that fits its max-interval (60) bars, so the counts come
 : at that scope and no finer, each year on its 1 January and each month on
 : its 1st (srch:facet-bins). They come from frus-tei's hierarchical date
 : facet, which Lucene counts, where reading each hit's date took a minute
 : for "state". ft:facets counts every hit of the query that found its
 : nodes, not only the nodes given, so the keyword leg's facets are taken
 : whole and the vector leg's hits that the keyword leg did not find (at
 : most $srch:VECTOR_K) are counted one by one; counting the vector
 : query's facets too would count the hits both legs found twice. On an
 : index without the facet, every hit is read, by day.
 :)
declare %private function srch:timeline-counts($keywordHits as element()*, $vectorHits as element()*, $dots as map(*)) as map(*) {
    let $facets := try { srch:facet-bins($keywordHits) } catch * { () }
    let $keyword :=
        if (map:size(($facets?counts, map {})[1]) gt 0 or empty($keywordHits)) then
            ($facets, map { "scope": "Y", "counts": map {} })[1]
        else
            map { "scope": "D", "counts": srch:read-counts($keywordHits, "D") }
    let $vectorOnly := $vectorHits except $keywordHits
    return map {
        "scope": $keyword?scope,
        "keyword": $keyword?counts,
        (: the meaning-only matches' counts by their dots, 1 to 5, so the
           meaning strength is applied when they are read (srch:date-counts) :)
        "meaning": map:merge(
            for $hit in $vectorOnly
            let $n := ($dots?(generate-id($hit)), 1)[1]
            group by $n
            return map:entry($n, srch:read-counts($hit, $keyword?scope))
        )
    }
};

(:~
 : The timeline's counts at a meaning strength: the keyword matches' and the
 : meaning-only matches' with $strength dots or more (srch:timeline-counts).
 :)
declare %private function srch:date-counts($counts as map(*), $strength as xs:integer?) as map(*) {
    let $parts := ($counts?keyword, map:keys($counts?meaning)[. ge ($strength, 1)[1]] ! $counts?meaning?(.))
    return map {
        "scope": $counts?scope,
        "counts": map:merge(
            for $date in distinct-values($parts ! map:keys(.))
            return map:entry($date, sum($parts ! .?($date)))
        )
    }
};

(:~
 : The date facet's counts at the scope the timeline will show them: the
 : years (one ft:facets call); when they span fewer than six, so that the
 : months may fit in 60 bars, each year's months; when those span fewer
 : than three, so that the days may, each month's days. Each call costs
 : about 30 ns a hit, so a walk of every month's days, over a thousand
 : calls for a broad search of the whole series, would cost as much as
 : reading every hit; this is at most ten calls. Where a scope may or may
 : not fit, the finer one is given: pb-timeline sums finer bins itself.
 :)
declare %private function srch:facet-bins($hits as element()*) as map(*) {
    let $years := ft:facets($hits, "date", ())
    let $ys := map:keys($years) ! xs:integer(.)
    return
        if (empty($ys)) then
            map { "scope": "Y", "counts": map {} }
        else if (max($ys) - min($ys) ge 6) then
            map { "scope": "Y", "counts": map:merge(for $y in map:keys($years) return map:entry($y || "-01-01", $years($y))) }
        else
            let $months :=
                for $y in map:keys($years)
                let $ms := ft:facets($hits, "date", (), $y)
                for $m in map:keys($ms)
                return map { "y": $y, "m": $m, "n": $ms($m) }
            let $index := $months ! (xs:integer(.?y) * 12 + xs:integer(.?m))
            return
                if (max($index) - min($index) ge 3) then
                    map { "scope": "M", "counts": map:merge($months ! map:entry(.?y || "-" || .?m || "-01", .?n)) }
                else
                    map { "scope": "D", "counts": map:merge(
                        for $month in $months
                        let $ds := ft:facets($hits, "date", (), ($month?y, $month?m))
                        for $d in map:keys($ds)
                        return map:entry($month?y || "-" || $month?m || "-" || $d, $ds($d))
                    ) }
};

(:~ A day (YYYY-MM-DD) as the key of its bar at a scope: its year's 1
 : January ("Y"), its month's 1st ("M") or itself ("D"); "?" stays. :)
declare %private function srch:timeline-bin($day as xs:string, $scope as xs:string) as xs:string {
    if ($day eq "?") then $day
    else if ($scope eq "Y") then substring($day, 1, 4) || "-01-01"
    else if ($scope eq "M") then substring($day, 1, 7) || "-01"
    else $day
};

(:~ A FRUS hit's day as frus-tei's date facet gives it: the day
 : (YYYY-MM-DD) of its earliest date, as written, not UTC's, or "?" when it
 : has none. Read from the stored range field (19850708T0000000500). :)
declare %private function srch:timeline-day($hit as element()) as xs:string {
    let $min := try { substring(ft:field($hit, "frus-search-date-min")[1], 1, 8) } catch * { () }
    return
        if (matches($min, "^\d{8}$")) then
            substring($min, 1, 4) || "-" || substring($min, 5, 2) || "-" || substring($min, 7, 2)
        else
            "?"
};

(:~
 : Whether Lucene could not parse the keywords in q: the results page then
 : shows how to fix them instead of an empty result list.
 :)
declare function srch:query-unreadable($context as map(*)) as xs:boolean {
    srch:results($context)?unreadable = true()
};

(: ============== per-type result rendering registry ============== :)

(:~
 : Title of a FRUS division hit: the division's own head (not a head
 : further down, which in a headless division belongs to a table, list or
 : figure), stripped of its leading document number. Some divisions have no
 : head in the source, mostly attachments (an enclosure that follows its
 : letter) and a few documents. An attachment then shows its label ("Tab A",
 : "Enclosure", "[Attachment 2]") when the data gives one, and any other
 : headless division "[Untitled]"; the xml:id is never a title.
 :)
declare %private function srch:frus-title($doc as element(tei:div)) as xs:string {
    let $heading := $doc/tei:head[1]
    (: a line break inside the head (chapter heads put their date range on
       a line of its own) separates words: "April 1986–August 1986",
       <lb/>, "Arms Control ..." :)
    let $headingString := normalize-space(string-join(
        (: one axis step, not $heading//(text() | tei:lb): eXist returns a
           parenthesized step unsorted, each element's own text before its
           children's, which turned "Mr. Seward to Mr. Haldeman." into
           ".Mr. Seward to Mr. Haldeman" :)
        for $node in $heading/descendant::node()[self::text() or self::tei:lb][not(ancestor::tei:note)]
        return if ($node instance of element(tei:lb)) then " " else string($node)
    ))
    return
        if ($headingString eq "") then
            (: the label names the attachment file's own division, not a
               headless division inside it :)
            let $label := $doc[parent::tei:body] ! normalize-space(head(root(.)//tei:teiHeader//tei:bibl[@type = 'frus-attachment-label']))
            return ($label, "[Untitled]")[. ne ""][1]
        else if (matches($headingString, "^" || $doc/@n || "\.")) then
            replace($headingString, "^" || $doc/@n || "\.\s+(.+)$", "$1")
        else if (matches($headingString, "^No\. " || $doc/@n || "[^\d]")) then
            replace($headingString, "^No\. " || $doc/@n || "(.+)$", "$1")
        else
            $headingString
};

(:~
 : Link of a FRUS division hit. The indexed hsg-url is the division's own
 : URL, but an attachment has no page of its own (hsgapi:is-attachment): it
 : is rendered as a section of its document, so the link goes to that
 : document's page with the hit's id as the fragment, through any nested
 : attachments. Keyword and vector hits both come through here.
 :)
declare %private function srch:frus-href($hit as element(tei:div), $indexed as xs:string?) as xs:string? {
    if (hsg:is-attachment($hit)) then
        let $owner := hsg:attachment-owner(root($hit)/tei:TEI)
        let $volume := normalize-space(head($owner//tei:bibl[@type = 'frus-volume-id']))
        let $document := normalize-space(head($owner//tei:bibl[@type = 'frus-division-id']))
        return
            if ($volume ne "" and $document ne "") then
                "/historicaldocuments/" || $volume || "/" || $document || "#" || $hit/@xml:id
            else
                $indexed
    else
        $indexed
};

(:~ One label/value row of a result card's metadata list. :)
declare %private function srch:meta-row($label as xs:string, $value as item()*) as element()+ {
    <dt>{$label}</dt>,
    <dd>{$value}</dd>
};

(:~ Copies of the hit with the search's matches marked (one per value of
 : the field, those with a match), from the field the search
 : used. With word forms, that is the stemmed field, except for a hit that
 : only the exact branch found (a wildcard term). Every query is a field
 : query (hsg-fulltext:(...) and the option fields), which util:expand does
 : not mark, so it is always ft:highlight-field-matches. :)
declare %private function srch:highlighted($hit as element(), $match as map(*)) as element()* {
    let $field := srch:match-field($match)
    (: one copy per value of the field; only those with a match matter :)
    let $marked := ft:highlight-field-matches($hit, $field)[.//exist:match]
    return
        if (empty($marked) and $field eq $srch:STEMMED_FIELD) then
            ft:highlight-field-matches($hit, "hsg-fulltext")[.//exist:match]
        else
            $marked
};

(:~ How many characters of context a snippet shows before its first match
 : and after its last, as hsg-shell's kwic width did. :)
declare variable $srch:SNIPPET_WIDTH as xs:integer := 40;

(:~ The most snippets a card shows. :)
declare variable $srch:SNIPPET_MAX as xs:integer := 5;

(:~
 : The "Keyword Results" snippets of a highlighted hit: at most five, each in
 : its own span. $highlighted is one copy per field value with a match
 : (srch:highlighted), and each copy is read in turn until five are found.
 : A match close to the one before it is highlighted in the same snippet
 : instead of starting another, so nearby matches ("Chernobyl ... Chernobyl
 : accident") don't each repeat the passage; context is cut at word
 : boundaries with white space collapsed; and a snippet whose text another
 : already shows (a heading repeated in the text, or the same value in two
 : copies) is left out. Replaces kwic:get-summary, which gave one window per
 : match, cut mid-word.
 :)
declare %private function srch:field-snippets($highlighted as element()*) as element(span)* {
    srch:copy-snippets($highlighted, $srch:SNIPPET_MAX, ())
};

declare %private function srch:copy-snippets($copies as element()*, $remaining as xs:integer,
        $seen as xs:string*) as element(span)* {
    if (empty($copies) or $remaining le 0) then
        ()
    else
        let $found := srch:snippets-of(head($copies), $srch:SNIPPET_WIDTH, $remaining)
        let $fresh :=
            for $snippet at $i in $found
            let $text := normalize-space($snippet)
            where not($text = ($seen, subsequence($found, 1, $i - 1) ! normalize-space(.)))
            return $snippet
        return (
            $fresh,
            srch:copy-snippets(tail($copies), $remaining - count($fresh), ($seen, $fresh ! normalize-space(.)))
        )
};

(:~
 : The snippets of one highlighted copy, at most $max. The copy is a flat
 : list of pieces: text, and the matches marked in it. Matches are grouped
 : into snippets first (srch:group-matches); each snippet then takes up to
 : $width characters before its first match and after its last, cut at word
 : boundaries. White space is collapsed only in the slices a snippet shows,
 : never across the whole text, which can run to tens of thousands of
 : characters.
 :)
declare %private function srch:snippets-of($copy as element(), $width as xs:integer, $max as xs:integer) as element(span)* {
    let $texts := $copy//text()
    let $raw := $texts ! string(.)
    let $isMatch := $texts ! exists(./parent::exist:match)
    let $groups := srch:group-matches(index-of($isMatch, true()), $raw, $width, $max)
    for $g in $groups
    let $first := $g?1
    let $last := $g?2
    (: the slices either side, long enough to fill $width after collapsing :)
    let $before := srch:spaces(srch:text-back($raw, $first - 1, 8 * $width, ""))
    let $post := srch:spaces(srch:text-on($raw, $last + 1, 8 * $width + 1, ""))
    let $cutBefore := string-length($before) gt $width
    let $cutAfter := string-length($post) gt $width
    return
        <span class="hsg-snippet">{
            if ($cutBefore) then
                "..." || replace(substring($before, string-length($before) - $width), "^\S*\s+", "")
            else
                replace($before, "^\s+", ""),
            for $p in $first to $last
            return if ($isMatch[$p]) then <span class="hi">{srch:spaces($raw[$p])}</span> else srch:spaces($raw[$p]),
            if ($cutAfter) then replace(substring($post, 1, $width + 1), "\s+\S*$", "") || "..." else $post
        }</span>
};

(:~ The last $n characters of the pieces up to $pos, read backwards only as
 : far as needed. :)
declare %private function srch:text-back($raw as xs:string*, $pos as xs:integer, $n as xs:integer,
        $text as xs:string) as xs:string {
    if ($pos lt 1 or string-length($text) ge $n) then
        substring($text, string-length($text) - $n + 1)
    else
        srch:text-back($raw, $pos - 1, $n, $raw[$pos] || $text)
};

(:~ The first $n characters of the pieces from $pos on, read only as far as needed. :)
declare %private function srch:text-on($raw as xs:string*, $pos as xs:integer, $n as xs:integer,
        $text as xs:string) as xs:string {
    if ($pos gt count($raw) or string-length($text) ge $n) then
        substring($text, 1, $n)
    else
        srch:text-on($raw, $pos + 1, $n, $text || $raw[$pos])
};

(:~
 : Match positions ($m, indexes into the copy's pieces $raw) grouped into
 : snippets, at most $max, each as [first, last]. A match joins the snippet
 : before it when the text between them is at most $width characters and
 : the snippet would still span at most 2 x $width; otherwise it starts the
 : next snippet. Lengths are counted with white space collapsed, as shown.
 :)
declare %private function srch:group-matches($m as xs:integer*, $raw as xs:string*,
        $width as xs:integer, $max as xs:integer) as array(*)* {
    if (empty($m) or $max le 0) then
        ()
    else
        let $first := head($m)
        let $last := srch:group-end($m, $raw, $width, 2, string-length(srch:spaces($raw[$first])))
        return (
            [$first, $last],
            srch:group-matches($m[. gt $last], $raw, $width, $max - 1)
        )
};

declare %private function srch:group-end($m as xs:integer*, $raw as xs:string*, $width as xs:integer,
        $i as xs:integer, $span as xs:integer) as xs:integer {
    let $prev := $m[$i - 1]
    let $next := $m[$i]
    return
        if (empty($next)) then
            $prev
        else
            (: the text between the two matches, collapsed; only its first
               stretch matters, so a long gap never runs the regex in full :)
            let $gap := string-length(srch:spaces(srch:text-on(subsequence($raw, 1, $next - 1), $prev + 1, 8 * $width, "")))
            let $span := $span + $gap + string-length(srch:spaces($raw[$next]))
            return
                if ($gap le $width and $span le 2 * $width) then
                    srch:group-end($m, $raw, $width, $i + 1, $span)
                else
                    $prev
};

(:~ Runs of white space, such as the source's line breaks and indentation,
 : as one space, keeping one at either end where the text had any: the
 : pieces of a snippet are joined, so their edges matter. Built on
 : normalize-space, which is far cheaper than replace() with a pattern. :)
declare %private function srch:spaces($text as xs:string?) as xs:string {
    let $n := normalize-space($text)
    return
        if ($n eq "") then
            if (string-length($text) gt 0) then " " else ""
        else
            (if (normalize-space(substring($text, 1, 1)) eq "") then " " else "")
            || $n
            || (if (normalize-space(substring($text, string-length($text))) eq "") then " " else "")
};

(:~ Metadata list of a card. :)
declare %private function srch:meta-list($rows as element()*) as element(dl)? {
    if (exists($rows)) then <dl class="hsg-result__meta">{$rows}</dl> else ()
};

(:~
 : Card content for a FRUS hit, a division file's tei:TEI: the place and
 : date chips and the recorded/encoded date rows (historical documents
 : only), the resource id, and the keyword snippets and score. The rows come
 : from the file's division; the matches, snippets and score belong to the
 : hit itself, whose text is the division's followed by its footnotes. No
 : facsimile link: search results don't offer one (OP#1432, a business
 : decision; the reference site didn't show it either).
 :)
declare %private function srch:frus-card($hit as element(tei:TEI), $match as map(*)) as map(*) {
    let $doc := $hit/tei:text/tei:body/tei:div
    let $docId := $doc/@xml:id
    let $volId := $hit/@xml:id
    (: the division subtype is a teiHeader bibl in this data model, not an
       attribute on the div (see ext:get-division-subtype), so the rows and
       chips reserved for historical documents key off that :)
    let $historical := ext:get-division-subtype($doc) eq "historical-document"
    let $dateline := ($doc//tei:dateline[.//tei:date])[1]
    let $date := ($dateline//tei:date)[1]
    let $dateString := normalize-space(string-join($date//text()[not(./ancestor::tei:note)]))
    let $placeName := ($doc//tei:placeName)[1]
    let $placeNameString := normalize-space(string-join($placeName//text()[not(./ancestor::tei:note)]))
    let $snippets := srch:field-snippets(srch:highlighted($hit, $match))
    return map {
        "tags": if ($historical) then ($placeNameString, $dateString)[. ne ""] else (),
        "summary": srch:meta-list((
            if ($historical) then (
                srch:meta-row("Recorded Date", ($dateString, "(None)")[. ne ""][1]),
                srch:meta-row("Recorded Location", ($placeNameString, "(None)")[. ne ""][1]),
                if ($date/@when) then srch:meta-row("Encoded Date", <code>when="{string($date/@when)}"</code>) else ()
            ) else (),
            srch:meta-row("Resource ID", $volId/string() || "/" || $docId/string()),
            if (exists($snippets)) then srch:meta-row("Keyword Results", $snippets) else ()
        ))
    }
};

(:~
 : What one hit renders as: title and href for the card heading, plus
 : "tags" (chips above the title) and "summary" (the metadata list), both
 : empty where a hit type has nothing to show. The href trusts the hsg-url Lucene field (module doc
 : above) except for the two element types with no such field.
 :)
(:~
 : Visits are indexed one by one (each visit element, in the visits
 : package's collection.xconf) but served a year to a page
 : (/departmenthistory/visits/2016), so a search would list one result
 : per visit, each titled for its visitor but linking to its year's page.
 : This keeps one hit per year, the year's best: the first in the fused
 : order of a hybrid search, else the highest keyword score, which the
 : relevance sort then orders by. "years" maps each year to all its
 : matching visits, for the card (srch:render-hit).
 :
 : map { "hits": the hits, a visit standing for its year; "years": map {
 : "2016": (visit, visit) } }
 :)
declare %private function srch:visits-by-year($hits as element()*, $fused as xs:boolean) as map(*) {
    let $visits := $hits[self::visit]
    return
        if (empty($visits)) then
            map { "hits": $hits, "years": map {} }
        else
            let $groups :=
                for $visit in $visits
                let $year := string(year-from-date(xs:date($visit/start-date)))
                group by $year
                let $best :=
                    if ($fused) then $visit[1]
                    else (for $v in $visit order by ft:score($v) descending return $v)[1]
                return map { "year": $year, "best": $best, "visits": $visit }
            let $best := $groups ! .?best
            return map {
                "hits": $hits[not(self::visit) or exists(. intersect $best)],
                "years": map:merge($groups ! map:entry(.?year, .?visits))
            }
};

(:~ A result card's map (srch:render-hit). :)
declare %private function srch:card($href as xs:string?, $title as xs:string, $rows as element()*) as map(*) {
    map { "title": $title, "href": $href, "tags": (), "summary": srch:meta-list($rows) }
};

(:~ The keyword row of a non-FRUS result card; FRUS reads its own in srch:frus-card. :)
declare %private function srch:keywords($hit as element(), $match as map(*)) as element()* {
    srch:keyword-row(srch:field-snippets(srch:highlighted($hit, $match)))
};

declare %private function srch:render-hit($hit as element(), $match as map(*), $visitYears as map(*)?) as map(*) {
    (: no inline functions here: one that refers to local variables keeps
       them, the hit and its match among them, after the request
       (srch:card, srch:keywords) :)
    let $href := ft:field($hit, "hsg-url")
    return
        typeswitch ($hit)
            case element(persName) return
                srch:card($href, string-join(($hit/forename, $hit/surname, $hit/genName), " "), srch:keywords($hit, $match))
            case element(visit) return
                (: one card per year page, as Travels has one per traveler:
                   the year's matching visits, who made them, and the
                   matches in them (srch:visits-by-year) :)
                let $year := string(year-from-date(xs:date($hit/start-date)))
                let $grouped := if (exists($visitYears)) then $visitYears($year) else ()
                let $visits := if (exists($grouped)) then $grouped else $hit
                let $visitors := distinct-values($visits ! normalize-space(string-join(visitor, ", ")))
                let $snippets := subsequence(($visits ! srch:field-snippets(srch:highlighted(., $match))), 1, 5)
                return srch:card($href, "Visits by Foreign Leaders in " || $year, (
                    srch:meta-row("Matching Visits", count($visits)),
                    srch:meta-row("Visitors", string-join($visitors, "; ")),
                    srch:keyword-row($snippets)
                ))
            case element(trips) return
                let $highlighted := srch:highlighted($hit, $match)
                (: the highlighted copies are flat field values, one per text
                   node, so a trip matches when its text holds a matched term :)
                let $terms := distinct-values($highlighted//exist:match ! lower-case(normalize-space(.)))
                let $count := count($hit/trip[some $t in $terms satisfies contains(lower-case(string(.)), $t)])
                return srch:card($href, "Travels: " || string-join($hit/trip[1]/name, ", "), (srch:meta-row("Matching Trips", $count), srch:keyword-row(srch:field-snippets($highlighted))))
            case element(tei:TEI) return
                (: FRUS: the hit is the division file, its title the division's :)
                map:merge((map { "title": srch:frus-title($hit/tei:text/tei:body/tei:div), "href": srch:frus-href($hit/tei:text/tei:body/tei:div, $href) }, srch:frus-card($hit, $match)))
            case element(tei:div) return
                if (ft:field($hit, "hsg-publication") = "frus" or starts-with(base-uri($hit), $srch:FRUS_COL)) then
                    map:merge((map { "title": srch:frus-title($hit), "href": srch:frus-href($hit, $href) }, srch:frus-card(root($hit)/tei:TEI, $match)))
                else
                    srch:card($href,
                        normalize-space(string-join(($hit/tei:head)[1]//text()[not(./ancestor::tei:note)])),
                        srch:keywords($hit, $match)
                    )
            case element(tei:body) return
                srch:card($href,
                    normalize-space(string-join(($hit/ancestor::tei:TEI//tei:titleStmt/tei:title)[1])),
                    srch:keywords($hit, $match)
                )
            default return
                map { "title": "Untitled result", "href": "#", "tags": (), "summary": () }
};

(:~ The "Keyword Results" row of the non-FRUS hit types. :)
declare %private function srch:keyword-row($snippets as element(span)*) as element()* {
    if (exists($snippets)) then srch:meta-row("Keyword Results", $snippets) else ()
};

(:~
 : How strongly each search matched each hit on the current page, keyed by
 : node id: a five-dot strength for the keyword search, and in a hybrid
 : search for the meaning search, when it found the hit (srch:keyword-dots,
 : srch:meaning-dots). A meaning-only hit has no keyword strength: ft:score
 : on it is its cosine similarity, which must not count as a keyword score.
 :)
declare %private function srch:found-by-facts($window as element()*, $scores as map(*), $best-keyword-score as xs:double?) as map(*) {
    map:merge(
        for $hit in $window
        let $id := generate-id($hit)
        let $keyword-hit := not(map:contains($scores?meaning, $id)) or map:contains($scores?both, $id)
        return map:entry($id, map {
            "keyword-dots": if ($keyword-hit) then srch:keyword-dots(ft:score($hit), $best-keyword-score) else (),
            "meaning-dots": srch:meaning-dots($scores?meaning($id))
        })
    )
};

(:~
 : A keyword match's strength on a five-dot scale: its score against the
 : best keyword score in the same search, rounded up to fifths, so the best
 : match has five dots and every match at least one. Lucene's scores don't
 : compare across searches (they grow with the number of words searched
 : for, and with how rare they are), so only this proportion means the same
 : in every search. Nothing for no score.
 :)
declare %private function srch:keyword-dots($score as xs:double?, $best as xs:double?) as xs:integer? {
    if (exists($score[. gt 0]) and exists($best[. gt 0])) then
        max((1, min((5, xs:integer(ceiling(5 * $score div $best))))))
    else ()
};

(:~
 : A meaning match's strength on a five-dot scale, from its cosine
 : similarity. Similarities on this corpus run from about 0.6 to 0.9, so
 : the steps are 0.05 apart from 0.70: 5 dots at 0.85 or more, 1 below
 : 0.70. Unlike the Keywords dots, which compare a hit with the best keyword
 : hit in the same search, these mean the same thing in every search.
 :)
declare %private function srch:meaning-dots($similarity as xs:double?) as xs:integer? {
    if (empty($similarity)) then ()
    else if ($similarity ge 0.85) then 5
    else if ($similarity ge 0.80) then 4
    else if ($similarity ge 0.75) then 3
    else if ($similarity ge 0.70) then 2
    else 1
};

(:~ A found-by chip: its label and a five-dot strength, which screen
 : readers hear as "Keywords: 4 of 5". :)
declare %private function srch:found-by-chip($kind as xs:string, $label as xs:string, $dots as xs:integer?) as element(li) {
    <li class="hsg-found-by__chip hsg-found-by__chip--{$kind}">{
        $label,
        if (exists($dots)) then (
            <span class="hsg-found-by__dots" aria-hidden="true">{
                for $i in 1 to 5 return <i class="{if ($i le $dots) then 'on' else 'off'}"/>
            }</span>,
            <span class="usa-sr-only">: {$dots} of 5</span>
        ) else ()
    }</li>
};

(:~
 : How a result was found: a "Keywords" chip when the keyword search found it,
 : and in a hybrid search a "Meaning" chip when the meaning search did, each
 : with a five-dot strength. A keyword search's results all have a
 : Keywords chip, whose dots compare each with the best match: sorted by date, they
 : show which results matter most. The cards show no bare scores: Lucene's
 : don't compare across searches, and the order of a hybrid list comes
 : from fusing the two rankings, which no single score explains.
 :)
declare %private function srch:found-by($facts as map(*)?) as element(ul)? {
    let $words := exists($facts?("keyword-dots"))
    let $meaning := exists($facts?("meaning-dots"))
    return
        if ($words or $meaning) then
            <ul class="hsg-found-by" aria-label="How this result was found">
            {
                if ($words) then srch:found-by-chip("keywords", "Keywords", $facts?("keyword-dots")) else (),
                if ($meaning) then srch:found-by-chip("meaning", "Meaning", $facts?("meaning-dots")) else ()
            }
            </ul>
        else
            ()
};

(: ============== template-facing functions ============== :)

declare function srch:results-summary($context as map(*)) as element(p) {
    let $r := srch:results($context)
    (: what was searched for, and within what: the same words whether or
       not anything was found :)
    let $criteria := string-join((
        if (normalize-space($r?q) ne "") then ("for keyword &#8220;" || $r?q || "&#8221;" || srch:match-phrase($r?match)) else (),
        if ($r?within = "entire-site" or empty($r?within)) then "across the entire Office of the Historian website"
        else "within " || string-join($r?within, ", "),
        if (exists($r?("range-start")) and exists($r?("range-end"))) then
            "between " || format-dateTime($r?("range-start"), "[MNn] [D], [Y]") || " and " || format-dateTime($r?("range-end"), "[MNn] [D], [Y]")
        else (),
        if (empty($r?dates)) then ()
        else if (exists($r?within[. ne "documents"])) then "with the historical documents dated (by earliest date) " || srch:dates-label($r?dates)
        else "dated (by earliest date) " || srch:dates-label($r?dates)
    ), " ")
    return
        if ($r?("hit-count") gt 0) then
            <p class="usa-prose hsg-results-summary">
                Displaying {$r?start}&#8211;{$r?end} of <span class="search-count">{format-number($r?("hit-count"), "#,###")}</span> results
                {
                    $criteria
                    || ", sorted by " || (switch ($r?("sort-by")) case "date-asc" return "dates (oldest first)" case "date-desc" return "dates (most recent first)" default return "relevance")
                }.
                { if ($r?mode eq "hybrid" and $r?("sort-by") eq "relevance" and map:size($r?scores?meaning) gt 0) then " Ranked by combining keyword and meaning matches." else () }
                { srch:strength-note($r) }
                { if (exists($r?took)) then " Search completed in " || format-number($r?took, "0.000") || "s." else () }
            </p>
        else
            <p class="usa-prose hsg-results-summary">No results were found {$criteria}.{ srch:strength-note($r) }</p>
};

(:~ Which matches the results leave out, unless all are listed: in hybrid
 : mode " Meaning matches under 4 of 5 are left out.", and in either mode
 : " Keyword matches under 3 of 5 are left out." :)
declare %private function srch:strength-note($r as map(*)) as xs:string? {
    let $notes := (
        if ($r?mode eq "hybrid" and $r?strength gt 1) then
            " Meaning matches under " || $r?strength || " of 5 are left out."
        else (),
        if ($r?("keyword-strength") gt 1) then
            " Keyword matches under " || $r?("keyword-strength") || " of 5 are left out."
        else ()
    )
    return if (exists($notes)) then string-join($notes) else ()
};

(:~ A meaning strength as the options name it. :)
declare %private function srch:strength-label($strength as xs:integer) as xs:string {
    srch:strength-short($strength)
};

(:~ A meaning strength as its button names it: All, 2+, 3+, 4+, 5. :)
declare %private function srch:strength-short($strength as xs:integer) as xs:string {
    switch ($strength)
    case 1 return "All"
    case 5 return "5"
    default return $strength || "+"
};

(:~ What a meaning strength lists, under its buttons: "4 of 5 or more
 : (default)". search-filters.js words it the same way as they change. :)
declare %private function srch:strength-sentence($strength as xs:integer) as xs:string {
    switch ($strength)
    case 1 return "All matches, however weak"
    case 5 return "5 of 5 only"
    default return $strength || " of 5 or more" || (if ($strength eq $srch:STRENGTH_DEFAULT) then " (default)" else "")
};

(:~ What a keyword strength lists, under its buttons: "3 of 5 or more".
 : search-filters.js words it the same way as they change. :)
declare %private function srch:keyword-strength-sentence($strength as xs:integer) as xs:string {
    switch ($strength)
    case 1 return "All keyword matches (default)"
    case 5 return "5 of 5 only"
    default return $strength || " of 5 or more"
};

(:~ The search page's address for a search (srch:applied-filters). :)
declare %private function srch:filter-href($context as map(*), $search as map(*)) as xs:string {
    $context?context-path || "/search?" || srch:pagination-query-string($search, 1)
};

(:~ A date and time as "Oct 22, 1962" (srch:applied-filters). :)
declare %private function srch:day($dateTime as xs:dateTime) as xs:string {
    format-dateTime($dateTime, "[MNn,*-3] [D], [Y]")
};

(:~
 : The filters a search has applied, each a link to the same search
 : without it, marked with an X: each match option, each section, the
 : date range, the dates picked on the timeline and each volume. With two or more, a last link clears them
 : all and keeps the keywords. Nothing when no filter is applied.
 :)
declare function srch:applied-filters($context as map(*)) as element(div)? {
    let $r := srch:results($context)
    let $within := $r?within[not(. = ("", "entire-site"))]
    let $sections := map:merge(srch:sections() ! map:entry(.?id, .?label))
    (: in the order the page sets them: the search options, the
       sections, the dates, the timeline's pick, the volumes :)
    let $filters := (
        for $option in ("stem", "case", "punct")[$r?match?(.)]
        return map {
            "label": switch ($option) case "stem" return "Word forms" case "case" return "Match case" default return "Match punctuation",
            "href": srch:filter-href($context, map:put($r, "match", map:put($r?match, $option, false())))
        },
        if ($r?mode eq "hybrid" and $r?strength ne $srch:STRENGTH_DEFAULT) then
            map {
                "label": "Meaning strength: " || srch:strength-label($r?strength),
                "href": srch:filter-href($context, map:put($r, "strength", $srch:STRENGTH_DEFAULT))
            }
        else (),
        if ($r?("keyword-strength") ne $srch:KEYWORD_STRENGTH_DEFAULT) then
            map {
                "label": "Keyword strength: " || srch:strength-label($r?("keyword-strength")),
                "href": srch:filter-href($context, map:put($r, "keyword-strength", $srch:KEYWORD_STRENGTH_DEFAULT))
            }
        else (),
        for $section in $within
        let $rest := $within[. ne $section]
        (: the dates and volumes filter only historical documents, and a
           search with dates is taken to be within them, so they go with
           that section :)
        let $without := if ($section eq "documents") then map:remove($r, ("start-date", "end-date", "start-time", "end-time", "volume-id", "dates")) else $r
        return map {
            "label": ($sections($section), $section)[1],
            "href": srch:filter-href($context, map:put($without, "within", if (exists($rest)) then $rest else "entire-site"))
        },
        if (exists($r?("range-start")) and exists($r?("range-end"))) then
            map {
                "label": srch:day($r?("range-start")) || " &#8211; " || srch:day($r?("range-end")),
                "href": srch:filter-href($context, map:remove($r, ("start-date", "end-date", "start-time", "end-time")))
            }
        else (),
        (: the dates picked on the timeline, a drill-down on its facet :)
        if (exists($r?dates)) then
            map {
                "label": "Timeline: " || replace(replace(srch:dates-label($r?dates), "^in ", ""), "^from (.+) to (.+)$", "$1 &#8211; $2"),
                "href": srch:filter-href($context, map:remove($r, "dates"))
            }
        else (),
        for $volume in $r?("volume-id")
        return map {
            "label": srch:volume-label($volume),
            "href": srch:filter-href($context, map:put($r, "volume-id", $r?("volume-id")[. ne $volume]))
        }
    )
    return
        if (empty($filters)) then ()
        else
            <div class="hsg-applied-filters">
                <span class="hsg-applied-filters__label" id="hsg-applied-filters-label">Filters and options:</span>
                <ul class="hsg-applied-filters__list" aria-labelledby="hsg-applied-filters-label">{
                    for $filter in $filters
                    return
                        <li>
                            <a class="hsg-applied-filter" href="{$filter?href}">
                                <span class="usa-sr-only">Remove filter: </span>{$filter?label}
                                <svg class="usa-icon" aria-hidden="true" focusable="false" role="img">
                                    <use href="{$context?context-path}/resources/images/sprite.svg#close"/>
                                </svg>
                            </a>
                        </li>,
                    if (count($filters) gt 1) then
                        <li>
                            <a class="hsg-applied-filters__clear" href="{srch:filter-href($context, map:merge((
                                map:remove($r, ("start-date", "end-date", "start-time", "end-time", "volume-id", "dates")),
                                map { "within": "entire-site", "match": map {}, "strength": $srch:STRENGTH_DEFAULT, "keyword-strength": $srch:KEYWORD_STRENGTH_DEFAULT }
                            ), map { "duplicates": "use-last" }))}">Clear all filters</a>
                        </li>
                    else ()
                }</ul>
            </div>
};
(:~ One date picked on the timeline: "1962", "October 1962" or "October 22, 1962" (srch:dates-label). :)
declare %private function srch:date-label($date as xs:string) as xs:string {
    let $parts := tokenize($date, "-")
    return
        switch (count($parts))
        case 1 return $date
        case 2 return format-date(xs:date($date || "-01"), "[MNn] [Y]")
        default return format-date(xs:date($date), "[MNn] [D], [Y]")
};

(:~ The dates picked on the timeline, for the summary: "1962", "October
 : 1962", "October 22, 1962", or the first and last of a range. :)
declare %private function srch:dates-label($dates as xs:string*) as xs:string {
    let $sorted := sort($dates)
    return
        if (count($sorted) eq 1) then "in " || srch:date-label($sorted)
        else "from " || srch:date-label($sorted[1]) || " to " || srch:date-label($sorted[last()])
};

(:~ One card per hit: chips, title link, metadata list. The
 : list keeps USWDS's usa-collection semantics; the card look is the theme's
 : (resources/css/hsg-theme.css, "Search results page"). :)
declare function srch:results-list($context as map(*)) as element(ul) {
    let $r := srch:results($context)
    let $found-by :=
        if (exists($r?q)) then srch:found-by-facts($r?hits, $r?scores, $r?("best-keyword-score"))
        else map {}
    return
        <ul class="usa-collection hsg-results">
        {
            for $hit in $r?hits
            let $rendered := srch:render-hit($hit, $r?match, $r?("visit-years"))
            return
                <li class="usa-collection__item">
                    <div class="usa-collection__body">
                        {
                            if (exists($rendered?tags)) then
                                <ul class="usa-collection__meta hsg-result__tags" aria-label="Place and date">
                                {
                                    for $tag in $rendered?tags
                                    return <li class="usa-collection__meta-item hsg-result__tag">{$tag}</li>
                                }
                                </ul>
                            else
                                ()
                        }
                        <h3 class="usa-collection__heading"><a href="{$context?context-path}{$rendered?href}">{$rendered?title}</a></h3>
                        { $rendered?summary }
                        { srch:found-by($found-by(generate-id($hit))) }
                    </div>
                </li>
        }
        </ul>
};

declare %private function srch:pagination-query-string($r as map(*), $start as xs:integer) as xs:string {
    string-join((
        "start=" || $start,
        "per-page=" || $r?("per-page"),
        if (normalize-space($r?q) ne "") then "q=" || encode-for-uri($r?q) else (),
        $r?within[not(. = ("", "entire-site"))] ! ("within=" || encode-for-uri(.)),
        $r?("volume-id") ! ("volume-id=" || encode-for-uri(.)),
        $r?("start-date")[. ne ""] ! ("start-date=" || .),
        $r?("end-date")[. ne ""] ! ("end-date=" || .),
        $r?("start-time")[. ne ""] ! ("start-time=" || .),
        $r?("end-time")[. ne ""] ! ("end-time=" || .),
        if (exists($r?dates)) then "timeline=" || srch:timeline-param($r?dates) else (),
        "sort-by=" || $r?("sort-by"),
        if ($r?mode eq "hybrid") then "mode=hybrid" else (),
        if ($r?mode eq "hybrid" and exists($r?strength) and $r?strength ne $srch:STRENGTH_DEFAULT) then "meaning-strength=" || $r?strength else (),
        if (exists($r?("keyword-strength")) and $r?("keyword-strength") ne $srch:KEYWORD_STRENGTH_DEFAULT) then "keyword-strength=" || $r?("keyword-strength") else (),
        ("stem", "case", "punct")[$r?match?(.)] ! (. || "=yes")
    ), "&amp;")
};

(:~ Previous/next link with its USWDS sprite arrow. :)
(:~ The Previous or Next link; without a $start it is hidden but keeps its
 : space (see hsg:pagination-arrow). :)
declare %private function srch:pagination-arrow($context as map(*), $r as map(*), $start as xs:integer?, $direction as xs:string) as element(li) {
    let $previous := $direction eq "previous"
    let $icon :=
        <svg class="usa-icon" aria-hidden="true" focusable="false" role="img">
            <use href="{$context?context-path}/resources/images/sprite.svg#{if ($previous) then 'navigate_before' else 'navigate_next'}"/>
        </svg>
    let $label := <span class="usa-pagination__link-text"><pb-i18n key="{if ($previous) then 'odd.previous' else 'odd.next'}">{if ($previous) then "Previous" else "Next"}</pb-i18n></span>
    let $content := if ($previous) then ($icon, $label) else ($label, $icon)
    return
        if (empty($start)) then
            <li class="usa-pagination__item usa-pagination__arrow hsg-pagination__placeholder" aria-hidden="true">
                <span class="usa-pagination__link usa-pagination__{$direction}-page">{$content}</span>
            </li>
        else
            <li class="usa-pagination__item usa-pagination__arrow">
                <a href="?{srch:pagination-query-string($r, $start)}" class="usa-pagination__link usa-pagination__{$direction}-page" aria-label="{if ($previous) then 'Previous' else 'Next'} page">
                    {$content}
                </a>
            </li>
};

declare function srch:pagination($context as map(*)) as element(nav)? {
    let $r := srch:results($context)
    let $perPage := $r?("per-page")
    let $pageCount := xs:integer(ceiling($r?("hit-count") div $perPage))
    return
        if ($pageCount le 1) then
            ()
        else
            let $currentPage := xs:integer(ceiling($r?start div $perPage))
            return
                <nav aria-label="Search results pagination" class="usa-pagination hsg-search-pagination">
                    <ul class="usa-pagination__list">
                    {
                        srch:pagination-arrow($context, $r, if ($currentPage le 1) then () else ($currentPage - 2) * $perPage + 1, "previous"),
                        for $item in hsg:page-window($currentPage, $pageCount)
                        return
                            if ($item instance of xs:string) then
                                <li class="usa-pagination__item usa-pagination__overflow" aria-label="ellipsis indicating non-visible pages"><span>{$item}</span></li>
                            else
                                <li class="usa-pagination__item usa-pagination__page-no">
                                    <a href="?{srch:pagination-query-string($r, ($item - 1) * $perPage + 1)}" class="usa-pagination__button{if ($item eq $currentPage) then ' usa-current' else ''}" aria-label="Page {$item}">
                                    { if ($item eq $currentPage) then attribute aria-current { "page" } else () }
                                    {$item}
                                    </a>
                                </li>,
                        srch:pagination-arrow($context, $r, if ($currentPage ge $pageCount) then () else $currentPage * $perPage + 1, "next")
                    }
                    </ul>
                </nav>
};

(:~
 : The search options under the search field (OP#1630, option F of the
 : search options redesign): a disclosure whose summary says what is on
 : even while it is closed, and inside it two groups, how to search and
 : how exactly to match.
 :
 : The method is a pair of radio buttons. Keywords, the default, submits
 : no parameter at all: resources/scripts/search-filters.js drops its
 : mode=keyword from the submission, as Juri's single hybrid checkbox
 : submitted nothing when unticked, so a keyword search keeps the URL
 : hsg-shell gave it and old bookmarks match. Without JavaScript the
 : form sends mode=keyword, which is read as the default anyway. Keywords
 : and meaning submits mode=hybrid.
 :
 : The three match options are checkboxes, each submitting name=yes when
 : ticked; they apply in either method. Word forms broadens a search,
 : case and punctuation narrow it, and each says so. Word forms gives way
 : to either sensitivity (srch:read-params), as before.
 :)
declare function srch:search-options($context as map(*)) as element(details) {
    let $hybrid := normalize-space(page:parameter($context, "mode", "keyword")) eq "hybrid"
    let $ticked := ("stem", "case", "punct")[normalize-space(page:parameter($context, ., "")) eq "yes"]
    let $strengthParam := normalize-space(page:parameter($context, "meaning-strength", ""))
    let $strength := if (matches($strengthParam, "^[1-5]$")) then xs:integer($strengthParam) else $srch:STRENGTH_DEFAULT
    let $keywordStrength := srch:keyword-strength-param($context)
    let $results := normalize-space(page:parameter($context, "q", "")) ne ""
    return
        <details class="hsg-search-options">
            {
                (: open on a results page whose search has options on, so
                   they can be seen and changed beside the results :)
                if ($results and ($hybrid or exists($ticked) or $keywordStrength ne $srch:KEYWORD_STRENGTH_DEFAULT)) then attribute open { "open" } else ()
            }
            <summary class="hsg-search-options__summary">
                <span class="hsg-search-options__label">Search options</span>
                <span class="hsg-search-options__state" data-hsg-search-state="">{srch:options-state($hybrid, $ticked, $strength, $keywordStrength)}</span>
            </summary>
            <div class="hsg-search-options__panel">
                <div class="hsg-search-options__groups">
                    <fieldset class="usa-fieldset hsg-search-options__group">
                        <legend class="hsg-search-options__legend">Search method</legend>
                        {
                            for $method in (
                                map { "value": "keyword", "label": "Keywords", "description": "Finds the words you type." },
                                map { "value": "hybrid", "label": "Keywords and meaning", "description": "Hybrid mode: also finds related wording, e.g. nuclear accident in Ukraine also finds Chernobyl." }
                            )
                            let $id := "mode-" || $method?value
                            return
                                <div class="usa-radio hsg-search-option">
                                    <input class="usa-radio__input" id="{$id}" type="radio" name="mode" value="{$method?value}" form="hsg-search">
                                    { if (($method?value eq "hybrid") eq $hybrid) then attribute checked { "checked" } else () }
                                    </input>
                                    <label class="usa-radio__label" for="{$id}">{$method?label}
                                        <span class="usa-radio__label-description">{$method?description}</span>
                                    </label>
                                </div>
                        }
                        {
                            (: how strong a meaning match must be to be listed,
                               for Keywords and meaning only (search-filters.js
                               enables it with that method) :)
                            ()
                        }
                        <div class="hsg-strength-group">
                        <p class="hsg-strength-group__title" id="strength-title">Strength</p>
                        <fieldset class="usa-fieldset hsg-search-option hsg-strength-row hsg-search-option--keyword-strength" aria-label="Keyword strength" aria-describedby="strength-hint">
                            <legend class="hsg-strength__legend">Keywords</legend>
                            <div class="hsg-strength__buttons">{
                                for $n in 1 to 5
                                let $id := "keyword-strength-" || $n
                                return (
                                    <input class="hsg-strength__input" type="radio" id="{$id}" name="keyword-strength" value="{$n}" form="hsg-search">
                                    { if ($n eq $keywordStrength) then attribute checked { "checked" } else () }
                                    </input>,
                                    <label class="hsg-strength__button" for="{$id}">{srch:strength-short($n)}</label>
                                )
                            }</div>
                            <p class="hsg-strength__state">
                                <span class="hsg-found-by__dots hsg-keyword-strength__dots" aria-hidden="true">{
                                    for $i in 1 to 5 return <i class="{if ($i le $keywordStrength) then 'on' else 'off'}"/>
                                }</span>
                                <span data-hsg-keyword-strength-state="">{srch:keyword-strength-sentence($keywordStrength)}</span>
                            </p>
                        </fieldset>
                        <fieldset class="usa-fieldset hsg-search-option hsg-strength-row hsg-search-option--strength" aria-label="Meaning strength" aria-describedby="strength-hint">
                        { if ($hybrid) then () else attribute disabled { "disabled" } }
                            <legend class="hsg-strength__legend">Meaning</legend>
                            <div class="hsg-strength__buttons">{
                                for $n in 1 to 5
                                let $id := "strength-" || $n
                                return (
                                    <input class="hsg-strength__input" type="radio" id="{$id}" name="meaning-strength" value="{$n}" form="hsg-search">
                                    { if ($n eq $strength) then attribute checked { "checked" } else () }
                                    </input>,
                                    <label class="hsg-strength__button" for="{$id}">{srch:strength-short($n)}</label>
                                )
                            }</div>
                            <p class="hsg-strength__state">
                                <span class="hsg-found-by__dots hsg-strength__dots" aria-hidden="true">{
                                    for $i in 1 to 5 return <i class="{if ($i le $strength) then 'on' else 'off'}"/>
                                }</span>
                                <span data-hsg-strength-state="">{srch:strength-sentence($strength)}</span>
                            </p>
                        </fieldset>
                        <span class="usa-hint hsg-strength-group__hint" id="strength-hint">Left finds more; right keeps only the stronger matches.</span>
                        </div>
                    </fieldset>
                    <fieldset class="usa-fieldset hsg-search-options__group">
                        <legend class="hsg-search-options__legend">Matching</legend>
                        {
                            for $option in (
                                map { "name": "stem", "label": "Word forms (stemming)", "effect": "broadens", "example": "hijack also finds hijacking, hijacked, hijackers" },
                                map { "name": "case", "label": "Exact case", "effect": "narrows", "example": "AID, the agency, not aid" },
                                map { "name": "punct", "label": "Exact punctuation", "effect": "narrows", "example": "Moscow’s, not every Moscow" }
                            )
                            let $id := "match-" || $option?name
                            return
                                <div class="usa-checkbox hsg-search-option">
                                    <input class="usa-checkbox__input" id="{$id}" type="checkbox" name="{$option?name}" value="yes" form="hsg-search">
                                    { if ($option?name = $ticked) then attribute checked { "checked" } else () }
                                    </input>
                                    <label class="usa-checkbox__label" for="{$id}">{$option?label}
                                        <span class="hsg-search-option__effect hsg-search-option__effect--{$option?effect}">{
                                            if ($option?effect eq "broadens") then "+ Broadens" else "&#x2212; Narrows"
                                        }</span>
                                        <span class="usa-checkbox__label-description">{$option?example}</span>
                                    </label>
                                </div>
                        }
                    </fieldset>
                </div>
                {
                    (: the same pair as the sidebar's filters: Apply options runs the
                       search with the options as set, keeping the keyword and
                       filters. Apply options is only on a results page: on the
                       landing page no search has run, and the Search button
                       runs it. :)
                    ()
                }
                <div class="hsg-search-options__actions">
                    <a class="usa-button usa-button--outline hsg-search-options__reset" href="{srch:reset-options-href($context)}">Reset options</a>
                    {
                        if ($results) then
                            <button class="usa-button hsg-search-options__apply" type="submit" form="{$srch:FORM_ID}">Apply options</button>
                        else ()
                    }
                </div>
            </div>
        </details>
};

(:~
 : What the options summary says: the method, with a meaning strength
 : other than the default, then a keyword strength other than the default,
 : then the match options that are on, "Keywords and meaning (strength 3+)
 : · Keyword strength 3+ · Word forms on". Word forms is left out while
 : case or punctuation is on, as the search leaves it out. The script that
 : keeps it current as boxes change (search-filters.js) words it the same
 : way.
 :)
declare %private function srch:options-state($hybrid as xs:boolean, $ticked as xs:string*, $strength as xs:integer, $keywordStrength as xs:integer) as xs:string {
    let $on := (
        if ($ticked = "stem" and not($ticked = ("case", "punct"))) then "Word forms" else (),
        if ($ticked = "case") then "Exact case" else (),
        if ($ticked = "punct") then "Exact punctuation" else ()
    )
    return
        (if ($hybrid) then "Keywords and meaning" else "Keywords")
        || (if ($hybrid and $strength ne $srch:STRENGTH_DEFAULT) then " (strength " || srch:strength-label($strength) || ")" else "")
        || (if ($keywordStrength ne $srch:KEYWORD_STRENGTH_DEFAULT) then " · Keyword strength " || srch:strength-label($keywordStrength) else "")
        || (if (exists($on)) then " · " || string-join(($on[1], subsequence($on, 2) ! lower-case(.)), ", ") || " on" else "")
};

(:~ The current search with the search options taken off: the same page
 : and parameters, minus mode, the match options and the page offset. :)
declare %private function srch:reset-options-href($context as map(*)) as xs:string {
    let $query := string-join(
        for $name in request:get-parameter-names()[not(. = ("mode", "meaning-strength", "keyword-strength", "stem", "case", "punct", "start"))]
        for $value in request:get-parameter($name, ())[normalize-space(.) ne ""]
        return encode-for-uri($name) || "=" || encode-for-uri($value),
        "&amp;"
    )
    return $context?context-path || "/search" || (if ($query ne "") then "?" || $query else "")
};

(:~ The results summary's note on the match options, after the keyword. :)
declare %private function srch:match-phrase($match as map(*)) as xs:string {
    let $parts := (
        if ($match?stem) then "its word forms" else (),
        if ($match?case) then "matching case" else (),
        if ($match?punct) then "matching punctuation" else ()
    )
    return
        if (empty($parts)) then ""
        else if ($match?stem) then " and " || string-join($parts, ", ")
        else ", " || string-join($parts, " and ")
};

(:~ The section checkboxes of the sidebar, on the landing and the results
 : page alike. $form names the form the boxes belong to (the sidebar sits
 : outside the search form's element).
 :
 : The first box, "Entire Office of the Historian Website", is ticked when no
 : section is chosen and is exclusive with the others
 : (resources/scripts/search-filters.js). It has no name: searching the whole
 : site is the absence of a within parameter, so URLs and legacy links stay
 : as they were. The sections are nested under it, indented, as parts of
 : the whole site, as hsg-shell nests them (OP#1627). :)
declare %private function srch:section-checkboxes($form as xs:string?, $selected as xs:string*) as element(div)+ {
    <div class="usa-checkbox">
        <input class="usa-checkbox__input" type="checkbox" id="within-entire-site" data-hsg-entire-site="">
        {
            if (exists($form)) then attribute form { $form } else (),
            if (empty($selected[not(. = ("", "entire-site"))])) then attribute checked { "checked" } else ()
        }
        </input>
        <label class="usa-checkbox__label" for="within-entire-site">Entire Office of the Historian Website</label>
    </div>,
    <div class="hsg-filter-subsections">
    {
        for $section in srch:sections()
        return
            <div class="usa-checkbox">
                <input class="usa-checkbox__input" type="checkbox" name="within" id="within-{$section?id}" value="{$section?id}">
                {
                    if (exists($form)) then attribute form { $form } else (),
                    if ($section?id = $selected) then attribute checked { "checked" } else ()
                }
                </input>
                <label class="usa-checkbox__label" for="within-{$section?id}">{$section?label}</label>
            </div>
    }
    </div>
};

(: ============== date filter (landing page and results sidebar) ============== :)

(:~ The date filter only applies to historical documents, so it is offered
 : only while that is the one section searched (reference parity: hsg-shell's
 : app.js shows it only when "Historical Documents" is the sole ticked box).
 : The volumes filter follows the same rule.
 : resources/scripts/search-filters.js keeps this in step as boxes change. :)
declare function srch:date-filter-active($within as xs:string*) as xs:boolean {
    deep-equal(distinct-values($within[. ne ""]), "documents")
};

(:~ The attributes of a filter group that only applies to historical
 : documents (the date filter and the volumes), marked for
 : resources/scripts/search-filters.js. Unless Historical Documents is the only
 : section, the group is disabled, so nothing in it is submitted, and with
 : $mode "hide" also hidden. The sidebar of both search pages shows its
 : groups disabled ("disable", OP#1440, OP#1436). :)
declare %private function srch:documents-only($within as xs:string*, $mode as xs:string) as attribute()+ {
    attribute data-hsg-documents-only { $mode },
    if (srch:date-filter-active($within)) then ()
    else (
        if ($mode eq "hide") then attribute hidden { "hidden" } else (),
        attribute disabled { "disabled" }
    )
};

(:~ "1985-06-12", "1985-06" or "1985" to its parts; absent parts are (). :)
declare %private function srch:date-parts($date as xs:string?) as map(*) {
    let $parts := tokenize(normalize-space($date), "-")[. ne ""]
    return map { "year": $parts[1], "month": $parts[2], "day": $parts[3] }
};

(:~ "13:05" to a 12-hour clock: hour 1, minute "05", pm. :)
declare %private function srch:time-parts($time as xs:string?) as map(*) {
    if (matches($time, "^\d{1,2}:\d{2}")) then
        let $hour := xs:integer(substring-before($time, ":"))
        return map {
            "hour": string(if ($hour eq 0) then 12 else if ($hour gt 12) then $hour - 12 else $hour),
            "minute": substring(substring-after($time, ":"), 1, 2),
            "pm": $hour ge 12
        }
    else
        map {}
};

(:~ One numeric part of a date or time. It has no name on purpose: only the
 : combined hidden field (srch:date-time-fields) is submitted. :)
declare %private function srch:part-field($id as xs:string, $label as xs:string, $value as xs:string?,
        $maxlength as xs:integer, $placeholder as xs:string, $hint as xs:string, $part as xs:string) as element(div) {
    <div class="usa-form-group usa-form-group--{if ($maxlength eq 4) then 'year' else 'month'}">
        <label class="usa-label" for="{$id}">{$label}</label>
        <input class="usa-input usa-input--inline usa-memorable-date__input" id="{$id}" type="text"
            inputmode="numeric" maxlength="{$maxlength}" pattern="[0-9]*" placeholder="{$placeholder}"
            aria-describedby="{$hint}" data-part="{$part}" value="{$value}"/>
    </div>
};

(:~
 : The start or end of the date filter, as on the reference site: month, day
 : and year, where a year alone or a month and year searches that whole year or
 : month, plus an optional hour and minute. resources/scripts/search-filters.js
 : combines the parts into the hidden start-date/end-date and
 : start-time/end-time fields on submit, so URLs keep the parameters the
 : backend and legacy deep links use; the parts are filled back from those
 : parameters here. $form names the search form when the fields sit outside it.
 :)
declare %private function srch:date-time-fields($context as map(*), $prefix as xs:string, $form as xs:string?) as element(div) {
    let $date := srch:date-parts(page:parameter($context, $prefix || "-date", ()))
    let $time := srch:time-parts(page:parameter($context, $prefix || "-time", ()))
    let $label := if ($prefix eq "start") then "Start" else "End"
    let $dateHint := $prefix || "-date-hint"
    let $timeHint := $prefix || "-time-hint"
    return
        <div class="hsg-date-time" data-date-prefix="{$prefix}">
            <fieldset class="usa-fieldset hsg-date-time__group">
                <legend class="usa-legend">{$label} date{if ($prefix eq "end") then <span class="usa-hint"> (optional)</span> else ()}</legend>
                <span class="usa-hint" id="{$dateHint}">{
                    if ($prefix eq "start") then
                        "For example: 12 07 1941. A year, or a month and year, on its own searches that whole period."
                    else
                        "For example: 08 15 1945. Leave blank to search only the start date or period."
                }</span>
                <div class="usa-memorable-date">
                    { srch:part-field($prefix || "-date-month", "Month", $date?month, 2, "MM", $dateHint, "month") }
                    { srch:part-field($prefix || "-date-day", "Day", $date?day, 2, "DD", $dateHint, "day") }
                    { srch:part-field($prefix || "-date-year", "Year", $date?year, 4, "YYYY", $dateHint, "year") }
                </div>
            </fieldset>
            <fieldset class="usa-fieldset hsg-date-time__group">
                <legend class="usa-legend">{$label} time<span class="usa-hint"> (optional)</span></legend>
                <span class="usa-hint" id="{$timeHint}">For example: {if ($prefix eq "start") then "09 00 am" else "05 00 pm"}</span>
                <div class="usa-memorable-date">
                    { srch:part-field($prefix || "-time-hour", "Hour", $time?hour, 2, "hh", $timeHint, "hour") }
                    { srch:part-field($prefix || "-time-minute", "Minute", $time?minute, 2, "mm", $timeHint, "minute") }
                    <div class="usa-form-group hsg-date-time__period">
                        <label class="usa-label" for="{$prefix}-time-period">am/pm</label>
                        <select class="usa-select" id="{$prefix}-time-period" data-part="period">
                            <option value="am">{if ($time?pm) then () else attribute selected { "selected" }}am</option>
                            <option value="pm">{if ($time?pm) then attribute selected { "selected" } else ()}pm</option>
                        </select>
                    </div>
                </div>
            </fieldset>
            <input type="hidden" id="{$prefix}-date" name="{$prefix}-date" value="{page:parameter($context, $prefix || '-date', '')}">{ if (exists($form)) then attribute form { $form } else () }</input>
            <input type="hidden" id="{$prefix}-time" name="{$prefix}-time" value="{page:parameter($context, $prefix || '-time', '')}">{ if (exists($form)) then attribute form { $form } else () }</input>
        </div>
};

(:~ The whole date filter: start and end. Disabled, so nothing in it is
 : submitted, and with $mode "hide" hidden, unless Historical Documents is
 : the only section searched (srch:documents-only). :)
declare %private function srch:date-filter($context as map(*), $within as xs:string*, $form as xs:string?,
        $class as xs:string, $legend as element(), $mode as xs:string) as element(fieldset) {
    <fieldset class="usa-fieldset {$class}">
        { srch:documents-only($within, $mode) }
        { $legend }
        { srch:date-time-fields($context, "start", $form) }
        { srch:date-time-fields($context, "end", $form) }
    </fieldset>
};

(: ============== results sidebar ============== :)

declare %private function srch:filter-group($title as xs:string, $hint as xs:string?, $controls as item()*) as element(fieldset) {
    srch:filter-group($title, $hint, $controls, ())
};

declare %private function srch:filter-group($title as xs:string, $hint as xs:string?, $controls as item()*,
        $attributes as attribute()*) as element(fieldset) {
    <fieldset class="usa-fieldset hsg-filter-group">
        { $attributes }
        <legend class="hsg-filter-group__title">{$title}</legend>
        { if (exists($hint)) then <p class="hsg-filter-group__hint">{$hint}</p> else () }
        { $controls }
    </fieldset>
};

(:~ A volume's short title (hsg:publication-short-title), as the Volumes
 : filter and the applied filters show it. Falls back to the bare id where
 : the volume's own title can't be read. :)
declare %private function srch:volume-label($volumeId as xs:string) as xs:string {
    srch:volume-titles($volumeId)?label
};

(:~ A volume's short and full titles, from $srch:VOLUME_CACHE, looked up and
 : kept on first use. A volume that isn't loaded is not kept. :)
declare %private function srch:volume-titles($volumeId as xs:string) as map(*) {
    let $create := cache:create($srch:VOLUME_CACHE, $srch:VOLUME_CACHE_CONFIG)
    let $cached := cache:get($srch:VOLUME_CACHE, $volumeId)
    return
        if (exists($cached)) then
            $cached
        else
            let $title := hsg:publication-title($volumeId)
            let $titles := map {
                "label": (hsg:publication-short-title($volumeId)[. ne ""], $title[. ne ""], $volumeId)[1],
                "title": ($title[. ne ""], $volumeId)[1]
            }
            let $put := if (exists($title)) then cache:put($srch:VOLUME_CACHE, $volumeId, $titles) else ()
            return $titles
};

(:~ Reset link for the sidebar: back to the keyword alone, dropping every filter. :)
declare %private function srch:reset-href($context as map(*)) as xs:string {
    $context?context-path || "/search?q=" || encode-for-uri(normalize-space(page:parameter($context, "q", "")))
};

(:~
 : The whole "Filter by" sidebar, the same on the landing and the results
 : page (OP#1436): the Sections, Date and Volumes groups and the Reset /
 : Apply buttons. Every control names the search form with @form (see
 : $srch:FORM_ID) instead of being nested in it; both pages give their
 : search form that id.
 :)
declare function srch:filters($context as map(*)) as element(div) {
    srch:filters($context, true())
};

(:~ $volumes false() is the landing page: its Volumes group has no options,
 : since they are the volumes of the current hits and there is no search yet,
 : only a note, so the sidebar has the same groups on both pages (OP#1436). :)
declare function srch:filters($context as map(*), $volumes as xs:boolean) as element(div) {
    (: the sections actually searched, so a date-only deep link (no within)
       shows Historical Documents ticked and its date filter open :)
    let $within := srch:read-params($context)?within[. ne "entire-site"]
    return
    <div class="hsg-search-filters">
        <h2 class="hsg-search-filters__heading">Filter by</h2>
        {
            srch:filter-group("Sections", (), srch:section-checkboxes($srch:FORM_ID, $within)),
            srch:date-filter($context, $within, $srch:FORM_ID, "hsg-filter-group hsg-date-filter",
                <legend class="hsg-filter-group__title">Date</legend>, "disable"),
            if ($volumes) then srch:filter-volumes($context, $within) else srch:filter-volumes-placeholder($within)
        }
        {
            (: the dates picked on the timeline ride along with every submit
               of the search form; search-timeline.js drops them when the
               form's own dates change, which replace them :)
            let $dates := srch:read-params($context)?dates
            return
                if (exists($dates)) then <input type="hidden" name="timeline" form="{$srch:FORM_ID}" value="{srch:timeline-param($dates)}" data-hsg-dates=""/>
                else ()
        }
        <div class="hsg-search-filters__actions">
            <a class="usa-button usa-button--outline" href="{srch:reset-href($context)}">Reset filters</a>
            <button class="usa-button" type="submit" form="{$srch:FORM_ID}">Apply filters</button>
        </div>
    </div>
};

(:~ "Sort by" select for the heading row of the results. It belongs to the
 : search form; resources/scripts/search-results.js submits it on change. :)
declare function srch:sort-select($context as map(*)) as element(div) {
    let $current := srch:read-params($context)?("sort-by")
    return
        <div class="hsg-sort">
            <label class="usa-label" for="sort-by">Sort by</label>
            <select class="usa-select" id="sort-by" name="sort-by" form="{$srch:FORM_ID}" data-submit-on-change="">
            {
                for $option in (
                    map { "value": "relevance", "label": "Relevance" },
                    map { "value": "date-asc", "label": "Dates (oldest first)" },
                    map { "value": "date-desc", "label": "Dates (most recent first)" }
                )
                return
                    <option value="{$option?value}">
                    { if ($option?value eq $current) then attribute selected { "selected" } else () }
                    {$option?label}
                    </option>
            }
            </select>
        </div>
};

(:~ The volumes the current hits fall in, as checkboxes. Absent when nothing
 : matched or no hit is a FRUS volume. The label is clamped to two lines by
 : the theme; the full title stays available as the tooltip. :)
(:~ The landing page's Volumes group: no search has run, so there are no
 : volumes to offer yet, only a note on where they come from. :)
declare %private function srch:filter-volumes-placeholder($within as xs:string*) as element(fieldset) {
    srch:filter-group("Volumes", (),
        <p class="hsg-filter-group__note">Run a search to choose from the volumes your results come from.</p>,
        srch:documents-only($within, "disable")
    )
};

declare %private function srch:filter-volumes($context as map(*), $within as xs:string*) as element(fieldset)? {
    let $r := srch:results($context)
    return
        if (empty($r?("results-vol-ids"))) then
            ()
        else
            (: the ticked volumes, then the first few others; the rest under
               "more volumes", so a broad search's hundreds don't fill the
               sidebar (OP#1442) :)
            let $ids := sort($r?("results-vol-ids"))
            let $ticked := $ids[. = $r?("volume-id")]
            let $others := $ids[not(. = $r?("volume-id"))]
            let $more := subsequence($others, $srch:VOLUMES_SHOWN + 1)
            return
            srch:filter-group("Volumes", (),
                (
                    ($ticked, subsequence($others, 1, $srch:VOLUMES_SHOWN)) ! srch:volume-checkbox(., . = $ticked),
                    if (empty($more)) then ()
                    else
                        <details class="hsg-disclosure hsg-volumes-more">
                            <summary class="hsg-disclosure__summary">{count($more) || " more " || (if (count($more) eq 1) then "volume" else "volumes")}</summary>
                            { $more ! srch:volume-checkbox(., false()) }
                        </details>
                ),
                srch:documents-only($within, "disable")
            )
};

declare %private function srch:volume-checkbox($volId as xs:string, $checked as xs:boolean) as element(div) {
    let $titles := srch:volume-titles($volId)
    return
        <div class="usa-checkbox">
            <input class="usa-checkbox__input" type="checkbox" name="volume-id" id="volume-{$volId}" value="{$volId}" form="{$srch:FORM_ID}">
            { if ($checked) then attribute checked { "checked" } else () }
            </input>
            <label class="usa-checkbox__label" for="volume-{$volId}" title="{$titles?title}">
                <span class="hsg-filter-group__label-text">{$titles?label}</span>
            </label>
        </div>
};
