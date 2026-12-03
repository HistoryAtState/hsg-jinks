xquery version "3.1";

module namespace countries="https://history.state.gov/ns/templates/countries";

declare namespace tei="http://www.tei-c.org/ns/1.0";

import module namespace hsg="https://history.state.gov/ns/templates/hsg" at "hsg.xqm";
import module namespace alpha="https://history.state.gov/ns/templates/alpha" at "alpha.xqm";

(:~
 : rdcr and wwdai are foreign apps (own .xar packages, not this app's own
 : data root) -- same absolute-collection-path technique used to read them
 : from countryapi:view/countryapi:archives-view.
 :)
declare variable $countries:RDCR_ARTICLES := "/db/apps/rdcr/articles";
declare variable $countries:WWDAI_ARTICLES := "/db/apps/wwdai/articles";

(:~
 : Alphabetical index of a countries/archives article collection (#1095).
 :
 : Shared by /countries/all and /countries/archives/all rather than
 : duplicated: hsg-shell's ch:list and archives:list independently
 : reimplemented "group by first letter of title" two different ways for the
 : two collections. Here it's one scan, parameterized by collection.
 :
 : On /countries/all, a leading "The " moves to the end, so e.g. "The
 : Bahamas" files under B as "Bahamas, The". A trailing "*" (the reference
 : site's marker for a former, dissolved or superseded country; the TEI has
 : no field for it, the title text carries it) stays last: "The Congo Free
 : State*" becomes "Congo Free State, The*", as ch:load-countries in
 : hsg-shell does. /countries/archives/all lists titles as they are, "The
 : Netherlands" under T, as archives:list does.
 :
 : @param $collection absolute collection path, e.g. "/db/apps/rdcr/articles"
 : @param $invert move a leading "The " to the end of the title
 :)
declare function countries:index-groups($collection as xs:string, $invert as xs:boolean) as map(*)* {
    let $articles :=
        for $doc in collection($collection)/tei:TEI
        let $short := normalize-space($doc//tei:titleStmt/tei:title[@type = 'short'])
        let $sort-title :=
            if ($invert and starts-with($short, 'The ')) then
                replace($short, '^(The) (.+?)(\*?)$', '$2, $1$3')
            else
                $short
        return map {
            "id": tokenize(document-uri(root($doc)), '/')[last()] => substring-before('.xml'),
            "title": $short,
            "sort-title": $sort-title,
            "letter": alpha:letter($sort-title)
        }
    for $group in $articles
    group by $letter := $group?letter
    order by $letter
    return map {
        "letter": $letter,
        "articles": (
            for $a in $group
            order by $a?sort-title
            return $a
        )
    }
};

(:~
 : The groups of countries:index-groups as alpha:listing takes them: a
 : letter and its list items, each linking to /{$route}/{id}.
 :
 : @param $route "countries" or "countries/archives"
 :)
declare function countries:letter-groups($context as map(*), $groups as map(*)*, $route as xs:string) as map(*)* {
    for $group in $groups
    return map {
        "letter": $group?letter,
        "items":
            for $a in $group?articles
            return <li><a href="{$context?context-path}/{$route}/{$a?id}">{$a?sort-title}</a></li>
    }
};

declare function countries:country-groups() as map(*)* {
    countries:index-groups($countries:RDCR_ARTICLES, true())
};

declare function countries:archive-groups() as map(*)* {
    countries:index-groups($countries:WWDAI_ARTICLES, false())
};

(:~
 : The title[@type='complete'] heading, used verbatim as <h1> on article
 : pages (ch:article-heading / archives:archive-title in hsg-shell).
 :)
declare function countries:article-heading($doc as document-node()) as xs:string {
    normalize-space($doc//tei:titleStmt/tei:title[@type = 'complete'])
};

(:~
 : The "<short title> - <suffix>" page title (ch:page-title /
 : archives:archive-pagetitle in hsg-shell).
 :)
declare function countries:page-title($doc as document-node(), $suffix as xs:string) as xs:string {
    normalize-space($doc//tei:titleStmt/tei:title[@type = 'short']) || " - " || $suffix
};

(:~
 : Trail of a country/archive article: Countries [> Archives] > title.
 : Deliberately its own function rather than reusing hsg:collection-trail
 : (FRUS-specific: assumes documents live under $config:data-default and
 : carry frus-division-type bibls). Distinguishes the two collections from
 : $context?doc?path rather than a separate flag, since vapi:view already
 : puts the absolute docid there. Empty without a context document; the
 : list pages supply their own trails.
 :)
declare function countries:article-trail($context as map(*)) as map(*)* {
    if (exists($context?doc)) then
        hsg:section-trail("countries", (
            if (starts-with($context?doc?path, $countries:WWDAI_ARTICLES)) then
                hsg:crumb-i18n("breadcrumb.archives", "Archives", "/countries/archives")
            else (),
            hsg:crumb(countries:article-heading($context?doc?content), ())
        ))
    else ()
};

(:~
 : The "Related Resources" panel on a country's article: a link to the
 : same country's page in the other publication, when it has one (the
 : Guide's Afghanistan article links to Afghanistan in the World Wide
 : Diplomatic Archives Index, and back), then the other publication's
 : index (OP#1571). The section's own pages are in the left sidebar.
 :)
declare function countries:related-resources($context as map(*), $kind as xs:string) as element(nav) {
    let $id := ($context?request?parameters?countryId, $context?request?parameters?archiveId)[1]
    let $other := if ($kind = "country") then $countries:WWDAI_ARTICLES else $countries:RDCR_ARTICLES
    let $other-path := if ($kind = "country") then "/countries/archives/" else "/countries/"
    let $other-doc := if ($id) then doc($other || "/" || $id || ".xml")[doc-available($other || "/" || $id || ".xml")] else ()
    return
        <nav class="hsg-sidebar-panel" aria-labelledby="related-resources-heading">
            <h2 class="hsg-sidebar-panel__title" id="related-resources-heading">Related Resources</h2>
            <ul class="usa-sidenav hsg-sidebar-panel__list">
            {
                if (exists($other-doc)) then
                    <li class="usa-sidenav__item">
                        <a href="{$context?context-path}{$other-path}{$id}">{countries:article-heading($other-doc)}</a>
                    </li>
                else (),
                <li class="usa-sidenav__item">
                {
                    if ($kind = "country") then
                        <a href="{$context?context-path}/countries/archives">World Wide Diplomatic Archives Index</a>
                    else
                        <a href="{$context?context-path}/countries">Guide to Country Recognition and Relations</a>
                }
                </li>
            }
            </ul>
        </nav>
};
