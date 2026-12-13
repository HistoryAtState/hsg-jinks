xquery version "1.0";

import module namespace xdb="http://exist-db.org/xquery/xmldb";
import module namespace cache="http://exist-db.org/xquery/cache" at "java:org.exist.xquery.modules.cache.CacheModule";

(: The following external variables are set by the repo:deploy function :)

(: file path pointing to the exist installation directory :)
declare variable $home external;
(: path to the directory containing the unpacked .xar package :)
declare variable $dir external;
(: the target collection into which the app is deployed :)
declare variable $target external;

declare function local:mkcol-recursive($collection, $components) {
    if (exists($components)) then
        let $newColl := concat($collection, "/", $components[1])
        return (
            xdb:create-collection($collection, $components[1]),
            local:mkcol-recursive($newColl, subsequence($components, 2))
        )
    else
        ()
};

(: Helper function to recursively create a collection hierarchy. :)
declare function local:mkcol($collection, $path) {
    local:mkcol-recursive($collection, tokenize($path, "/"))
};

(: Drop the cached search results ($srch:CACHE in modules/templates/search.xqm):
   they were computed by the previous version, and the first search after the
   install creates the cache again with the current settings. :)
cache:destroy("hsg-search"),
(: and the volume titles of the Volumes filter ($srch:VOLUME_CACHE), which may
   change with the data :)
cache:destroy("hsg-volume-titles"),

local:mkcol(repo:get-root(), replace($target, "^.*/([^/]+)$", "$1")),
sm:chgrp(xs:anyURI($target), "tei"),
sm:chown(xs:anyURI($target), "tei"),

(: store the app files :)
xdb:store-files-from-pattern($target, $dir, 'index.xql'),
(: store the collection configuration :)
local:mkcol("/db/system/config", $target),
xdb:store-files-from-pattern(concat("/system/config", $target), $dir, "*.xconf")