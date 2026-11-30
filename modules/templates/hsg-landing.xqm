xquery version "3.1";

(:~
 : HSG-specific landing page building blocks.
 :
 : Latest News is not authored in the landing TEI document: it is driven by the
 : carousel data package (/db/apps/carousel), the same data source the old
 : hsg-shell home page used. templates/hsg-blocks.html renders every topic
 : named in display-order.xml, in that order, as a grid of cards. When the
 : carousel package is not installed hsg-landing:news-topics returns the empty
 : sequence and the section does not appear.
 :)
module namespace hsg-landing="http://history.state.gov/ns/templates/landing";

declare variable $hsg-landing:carousel-data := "/db/apps/carousel/data";

(:~ The Latest News topics, in display-order.xml order. :)
declare function hsg-landing:news-topics() as element(topic)* {
    let $order := doc($hsg-landing:carousel-data || "/display-order/display-order.xml")
    let $ids := $order//topic-id ! string(.)
    for $topic in collection($hsg-landing:carousel-data || "/entries")/topic[id = $ids]
    order by index-of($ids, $topic/id/string())
    return $topic
};

(:~ The topic's type (publication, office-news, ...) as the card's tag. :)
declare function hsg-landing:tag($topic as element(topic)) {
    let $type := normalize-space($topic/type)
    return
        if ($type) then
            <span class="usa-tag">{translate($type, "-", " ")}</span>
        else
            ()
};

(:~ Prefix app-internal links (leading slash) with the site root or, in a
 : development deployment, the app's context path — same convention as the
 : generated menu. External URLs pass through unchanged. :)
declare function hsg-landing:href($context as map(*), $link as xs:string) {
    if (starts-with($link, "/")) then
        head(($context?defaults?site-root, $context?context-path)) || $link
    else
        $link
};

(:~ The topic's creation date for the card footer. :)
declare function hsg-landing:date($topic as element(topic)) {
    let $datetime := $topic/created-datetime[. castable as xs:dateTime]
    return
        if ($datetime) then
            <span class="card-date">{format-dateTime(xs:dateTime($datetime), "[MNn] [D], [Y]")}</span>
        else
            ()
};
