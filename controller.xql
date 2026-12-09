xquery version "3.0";

import module namespace config="http://www.tei-c.org/tei-simple/config" at "modules/config.xqm";

declare variable $exist:path external;
declare variable $exist:resource external;
declare variable $exist:controller external;
declare variable $exist:prefix external;
declare variable $exist:root external;


declare variable $allowOrigin := local:allowOriginDynamic(request:get-header("Origin"));

declare function local:allowOriginDynamic($origin as xs:string?) {
    let $origin := replace($origin, "^(\w+://[^/]+).*$", "$1")
    return
        if (local:checkOriginWhitelist($config:origin-whitelist, $origin)) then
            $origin
        else
            "*"
};

declare function local:checkOriginWhitelist($regexes, $origin) {
    if (empty($regexes)) then
        false()
    else if (matches($origin, head($regexes))) then
        true()
    else
        local:checkOriginWhitelist(tail($regexes), $origin)
};

if ($exist:path eq '') then
    <dispatch xmlns="http://exist.sourceforge.net/NS/exist">
        <redirect url="{$config:context-path}/"/>
    </dispatch>

(: the landing page lives at / :)
else if ($exist:path eq "/index.html") then
    <dispatch xmlns="http://exist.sourceforge.net/NS/exist">
        <redirect url="{$config:context-path}/{
            let $query := request:get-query-string()
            return if ($query) then "?" || $query else ()
        }"/>
    </dispatch>

(: static HTML page for API documentation should be served directly to make sure it is always accessible :)
else if ($exist:path eq '/api.html') then
    <dispatch xmlns="http://exist.sourceforge.net/NS/exist">
        <forward url="{$exist:controller}/templates/api.html"/>
    </dispatch>
    
(: static resources from the resources, transform, templates, odd or modules subdirectories
   are returned directly, at the app root only: served below any path, every page address
   could be extended into an endless number of addresses answering 200 (OP#1527) :)
else if (matches($exist:path, "^/(resources|transform|templates)/")
    or matches($exist:path, "^/odd/.*\.css$")
    or $exist:path eq '/robots.txt'
    or matches($exist:path, "^/modules/.*\.json$")) then
    let $dir := replace($exist:path, "^/(resources|transform|modules|templates|odd)/.*$", "$1")
    return
        <dispatch xmlns="http://exist.sourceforge.net/NS/exist">
            <forward url="{$exist:controller}/{$dir}/{substring-after($exist:path, '/' || $dir || '/')}">
            {
                if ($dir = "transform") then
                    <set-header name="Cache-Control" value="no-cache"/>
                else if (contains($exist:path, "/resources/fonts/")) then
                    <set-header name="Cache-Control" value="max-age=31536000"/>
                else (
                    <set-header name="Access-Control-Allow-Origin" value="{$allowOrigin}"/>,
                    if ($allowOrigin = "*") then () else <set-header name="Access-Control-Allow-Credentials" value="true"/>,
                    (: stylesheets, scripts and translations change with every
                       deploy under the same address: without Cache-Control,
                       browsers keep them for a guessed while without asking, and
                       a new page showed with the old styles (OP#1644). no-cache
                       has them ask each time; while unchanged, the answer is a
                       304 with no body (If-Modified-Since against Last-Modified) :)
                    if (matches($exist:path, "\.(css|js|mjs|json)$")) then
                        <set-header name="Cache-Control" value="no-cache"/>
                    else ()
                )
            }
            </forward>
        </dispatch>

(: other images are resolved against the data collection and also returned directly :)
else if (matches($exist:resource, "\.(png|jpg|jpeg|gif|tif|tiff|txt|mei)$", "s")) then
    <dispatch xmlns="http://exist.sourceforge.net/NS/exist">
        <forward url="{$exist:controller}/data/{$exist:path}"/>
    </dispatch>

(: all other requests are passed on the Open API router :)
else
    let $main :=
        if (matches($exist:path, "^/+api/+(?:odd|lint)")) then 
            "api-odd.xql" 
        else if (matches($exist:path, "^/+api/+actions/+fix-odds$")) then
            "api-actions.xql"
        else if (matches($exist:path, "/+tex$") or matches($exist:path, "/+api/+(?:actions/reindex|actions/file-sync)$")) then
            "api-dba.xql"
        else 
            "api.xql"
    let $method := request:get-method()
    let $cors := (
        <set-header xmlns="http://exist.sourceforge.net/NS/exist" name="Access-Control-Allow-Origin" value="{$allowOrigin}"/>,
        if ($allowOrigin = "*") then () else <set-header xmlns="http://exist.sourceforge.net/NS/exist" name="Access-Control-Allow-Credentials" value="true"/>,
        <set-header xmlns="http://exist.sourceforge.net/NS/exist" name="Access-Control-Allow-Headers" value="Content-Type, api_key, Authorization"/>,
        <set-header xmlns="http://exist.sourceforge.net/NS/exist" name="Access-Control-Expose-Headers" value="pb-start, pb-total"/>
    )
    return
        (: OPTIONS lists the methods of the matched route (eeditiones/roaster#89).
         : The XQuery servlet leaves OPTIONS to its default answer, so
         : options.xql runs as a GET view, like HEAD below. :)
        if ($method = "OPTIONS") then
            <dispatch xmlns="http://exist.sourceforge.net/NS/exist">
                <forward url="{$exist:controller}/modules/lib/noop.xql"/>
                <view>
                    <forward url="{$exist:controller}/modules/lib/options.xql" method="GET">{ $cors }</forward>
                </view>
            </dispatch>
        (: Roaster answers HEAD with 405 (eeditiones/roaster#181). A view can
         : change the method, so the router runs as a GET view and the
         : servlet drops the body. :)
        else if ($method = "HEAD") then
            <dispatch xmlns="http://exist.sourceforge.net/NS/exist">
                <forward url="{$exist:controller}/modules/lib/noop.xql"/>
                <view>
                    <forward url="{$exist:controller}/modules/lib/{$main}" method="GET">
                        { $cors }
                        <set-header name="Access-Control-Allow-Methods" value="GET, POST, DELETE, PUT, PATCH, OPTIONS"/>
                    </forward>
                </view>
            </dispatch>
        else
            <dispatch xmlns="http://exist.sourceforge.net/NS/exist">
                <forward url="{$exist:controller}/modules/lib/{$main}">
                    { $cors }
                    <set-header name="Access-Control-Allow-Methods" value="GET, POST, DELETE, PUT, PATCH, OPTIONS"/>
                </forward>
            </dispatch>