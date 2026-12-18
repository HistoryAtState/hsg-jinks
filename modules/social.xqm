xquery version "3.1";

(:~
 : Social media cards (OP#1659): the Open Graph and X card tags that link
 : previews on X, Facebook, LinkedIn, Slack and Teams read.
 :
 : Every page passes through pc:process (modules/precompile.xqm), which hands
 : the rendered page to social:add-tags. The tags restate what the page
 : already says about itself: its <title> and its meta description, so they
 : stay right for every page template without each one declaring them.
 :
 : Ported from hsg-shell's $config:OPEN_GRAPH (HistoryAtState/hsg-shell#394,
 : described on the hsg-project wiki page "Social Media Cards"), which was
 : never switched on there.
 :)
module namespace social="https://history.state.gov/ns/social";

import module namespace config="http://www.tei-c.org/tei-simple/config" at "config.xqm";

declare variable $social:SITE-NAME := "Office of the Historian";

(: The card every page shares: the Office's vertical flag logo from the
   Department's brand system (a-sks-oh-flag-logo-vertical-navy: the U.S. flag
   and the Department's seal above "Bureau of Administration", "Office of the
   Historian" and "U.S. Department of State"), unaltered, centered on white,
   at the 1200 by 630 the large
   "summary_large_image" card and Facebook's and LinkedIn's previews expect.
   Few pages have an image of their own, and none yet large enough to
   replace it. Served by the app, at the page's base address. :)
declare variable $social:IMAGE := map {
    "path": "/resources/images/social-card.png",
    "width": "1200",
    "height": "630",
    "type": "image/png",
    "alt": "The U.S. flag and the Department of State seal above Bureau of Administration, Office of the Historian, U.S. Department of State"
};

declare variable $social:X-ACCOUNT := "@HistoryAtState";

(: The site's public address. Every history.state.gov host, test included,
   names it in the cards: nginx keeps one cached copy of a page for all of
   them (its cache key leaves out the host, so a crawl of the test site fills
   the live cache), and a copy rendered for test.history.state.gov would
   otherwise send live readers' previews to the test host, which refuses
   them. :)
declare variable $social:SITE-URL := "https://history.state.gov";

(:~
 : The rendered page with the social media tags added to its head. Anything
 : that is not a whole HTML page, or a page that already has them, passes
 : through unchanged.
 :)
declare function social:add-tags($page as item()*) as item()* {
    for $item in $page
    return
        typeswitch ($item)
            case document-node() return
                document { social:add-tags($item/node()) }
            case element(html) return
                let $head := $item/head
                return
                    if (empty($head) or exists($head/meta[@property = 'og:title'])) then
                        $item
                    else
                        element html {
                            $item/@*,
                            for $node in $item/node()
                            return
                                if ($node is $head) then
                                    element head { $head/@*, $head/node(), social:tags($head) }
                                else
                                    $node
                        }
            default return
                $item
};

(:~ The tags for a page, from its head. :)
declare function social:tags($head as element(head)) as element(meta)* {
    let $base := social:base-url()
    let $url := social:page-url()
    let $meta := normalize-space($head/meta[@name = 'description'][1]/@content)
    (: A FRUS page's description (hsg:head-meta) is "<heading> — Document N
       of <volume> — Office of the Historian", while its <title> is only
       "Historical Documents", as on production: the heading makes the
       better card title, and the rest its description. :)
    let $parts := tokenize($meta, " — ")[. ne $social:SITE-NAME]
    let $from-description := count($parts) gt 1
    let $title :=
        if ($from-description) then $parts[1]
        else if (social:is-home($url)) then $social:SITE-NAME
        else social:title($head/title)
    let $description :=
        if ($from-description) then string-join(tail($parts), " — ")
        else $meta[. ne $social:SITE-NAME]
    return (
        <meta property="og:site_name" content="{$social:SITE-NAME}"/>,
        <meta property="og:type" content="website"/>,
        <meta property="og:title" content="{$title}"/>,
        $description[. ne ''] ! <meta property="og:description" content="{.}"/>,
        $url ! <meta property="og:url" content="{.}"/>,
        $base ! <meta property="og:image" content="{. || $social:IMAGE?path}"/>,
        <meta property="og:image:type" content="{$social:IMAGE?type}"/>,
        <meta property="og:image:width" content="{$social:IMAGE?width}"/>,
        <meta property="og:image:height" content="{$social:IMAGE?height}"/>,
        <meta property="og:image:alt" content="{$social:IMAGE?alt}"/>,
        <meta name="twitter:card" content="summary_large_image"/>,
        <meta name="twitter:site" content="{$social:X-ACCOUNT}"/>
    )
};

(:~
 : The page's title without the " - Office of the Historian" every title ends
 : with (OP#1333): og:site_name says that, and previews show both.
 :)
declare function social:title($title as element(title)?) as xs:string {
    let $text := normalize-space($title)
    let $suffix := " - " || $social:SITE-NAME
    let $page :=
        if (ends-with($text, $suffix)) then
            substring($text, 1, string-length($text) - string-length($suffix))
        else
            $text
    return ($page[. ne ''], $social:SITE-NAME)[1]
};

(:~ The home page, whose <title> is "Latest News", as on production. :)
declare function social:is-home($url as xs:string?) as xs:boolean {
    exists($url) and matches($url, "^https?://[^/]+(/exist/apps/[^/]+)?/?$")
};

(:~
 : The address of the app's root as readers see it: behind the proxy
 : (X-Forwarded-Host set) the site's root, as $config:context-path also
 : assumes; on a local instance /exist/apps/hsg-jinks. Empty outside a request.
 : For any history.state.gov host, test.history.state.gov included, it is
 : $social:SITE-URL, the address the cached page is shared under. Another
 : forwarded host loses any port: the proxy passes on the port it listens on
 : inside the network, which readers and link crawlers cannot reach; they
 : come in on 443.
 :)
declare function social:base-url() as xs:string? {
    try {
        let $forwarded := replace(normalize-space(tokenize(request:get-header("X-Forwarded-Host"), ",")[1]), ":\d+$", "")
        return
            if (matches($forwarded, "(^|\.)history\.state\.gov$", "i")) then
                $social:SITE-URL
            else if ($forwarded ne '') then
                "https://" || $forwarded
            else
                request:get-scheme() || "://" || request:get-server-name()
                || (request:get-server-port()[not(. = (80, 443))] ! (":" || .))
                || social:app-path()
    } catch * {
        ()
    }
};

(:~ The address readers see for this page, without its query string. :)
declare function social:page-url() as xs:string? {
    try {
        let $uri := request:get-uri()
        let $app-path := social:app-path()
        let $path :=
            if (starts-with($uri, $app-path)) then substring-after($uri, $app-path) else $uri
        return
            social:base-url() ! (. || ($path[. ne ''], "/")[1])
    } catch * {
        ()
    }
};

(:~ The app's path on a local instance, /exist/apps/hsg-jinks. :)
declare %private function social:app-path() as xs:string {
    request:get-context-path() || "/apps/" || replace($config:app-root, "^.*/", "")
};
