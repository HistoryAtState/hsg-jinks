xquery version "3.1";

module namespace config="http://e-editiones.org/tei-publisher/odd-global";

declare namespace tei="http://www.tei-c.org/ns/1.0";
declare namespace xi="http://www.w3.org/2001/XInclude";


(:
    Determine the application root collection from the current module load path.
:)
declare variable $config:app-root :=
    let $rawPath := system:get-module-load-path()
    let $modulePath :=
    (: strip the xmldb: part :)
    if (starts-with($rawPath, "xmldb:exist://")) then
        if (starts-with($rawPath, "xmldb:exist://embedded-eXist-server")) then
            substring($rawPath, 36)
        else
            substring($rawPath, 15)
    else
        $rawPath
    return
        substring-before($modulePath, "/modules")
;

(:~
 : The root of the collection hierarchy containing data.
 :)
 
    
    declare variable $config:data-root := "/db/apps/frus-tei";
    


(:~
 : The root of the collection hierarchy containing registers data.
 :)
declare variable $config:register-root := $config:data-root || "/registers";

(:~
 : The name of the FRUS volumes collection inside the frus-tei package
 : (PR #32 review): compiled ODD transforms import this module under the
 : global: prefix, so models reference it as $global:frus-volumes instead
 : of hardcoding the literal. Keep in sync with generated-config.xql's
 : $config:frus-volumes (this module cannot import it: odd-global must
 : stay dependency-free for the transform pipeline).
 :)
declare variable $config:frus-volumes as xs:string := "data";

(:~
 : The default data collection.
 :)

  declare variable $config:data-default as xs:string :=   $config:data-root || "/" || $config:frus-volumes;


(:~
 : Addressing method used in the app: by id or not
 :)

    declare variable $config:address-by-id as xs:boolean :=  false() ;


(: The app has no browse page (OP#627: /browse.html was a USWDS-profile
   demo, removed); the register facet links the base ODD builds from this
   point at the app's real collection root instead. :)
declare variable $config:browse-page := "historicaldocuments";

(:~
 : Database path of the document a node being rendered belongs to.
 :
 : ODD models must not derive this from base-uri(/) (PR #32 review). "/" is
 : shorthand for the root of the *context* item, so the expression only means
 : what a model intends while a context node happens to be in scope: run the
 : same string anywhere else (eXide, a unit test) and it resolves to every
 : document in the database instead, raising XPTY0004. The view pipeline
 : already carries the node it is rendering in $parameters?root
 : (page:transform sets it, and the base ODD's own pb model reads it the same
 : way), so take it from there.
 :
 : The node is only a fallback, for transforms invoked without that parameter.
 : Both are checked because either may be an in-memory fragment, which has no
 : document URI at all; when neither is a stored document the result is the
 : empty string, so callers can string-test it without a cardinality guard.
 :)
declare function config:source-uri($parameters as map(*)?, $node as node()?) as xs:string {
    head((
        for $candidate in ($parameters?root, $node)
        let $uri := document-uri(root($candidate))
        where exists($uri)
        return string($uri),
        ""
    ))
};

(:~
 : The footnotes of a FRUS division's page, in the order their markers appear
 : on it: the division's own, and those of every attachment xincluded into it,
 : in the place each is included, through nested attachments (d5-a1-a1 is
 : included by d5-a1). Other includes, a chapter's documents, have pages of
 : their own and are not followed. A note follows its anchor (note/@corresp = "#" ||
 : anchor/@xml:id); a note no anchor points at comes after its file's other
 : notes.
 :
 : frus-tei 2 numbers each file's footnote ids on their own ({file id}-f{n},
 : d35-a1-f1), so an id is unique on the page whatever its attachments, and
 : the models use it as the HTML id. @n is the printed mark only.
 :)
declare function config:footnotes($tei as element(tei:TEI)?) as element(tei:note)* {
    config:footnotes($tei, 10)
};

declare %private function config:footnotes($tei as element(tei:TEI)?, $depth as xs:integer) as element(tei:note)* {
    let $notes := $tei/tei:standOff//tei:note[@corresp]
    (: read once: a search of $notes for each anchor is slow in a document with
       hundreds of footnotes :)
    let $by-anchor := map:merge($notes ! map:entry(string(@corresp), .), map { "duplicates": "combine" })
    let $ordered :=
        for $node in $tei/tei:text//(tei:anchor[@xml:id] | xi:include[matches(@href, "-a[0-9]+\.xml$")])
        return
            typeswitch ($node)
                case element(xi:include) return
                    let $uri := util:collection-name($node) || "/" || $node/@href
                    return
                        if ($depth gt 0 and doc-available($uri)) then
                            config:footnotes(id($node/@xpointer, doc($uri))/ancestor-or-self::tei:TEI, $depth - 1)
                        else
                            ()
                default return
                    $by-anchor("#" || $node/@xml:id)
    return (
        $ordered,
        $notes except $ordered
    )
};

(:~
 : The HTML id of a FRUS footnote, from its anchor's xml:id ($id): the note's
 : list item takes it, its marker takes it plus "ref", and a pointer to the
 : footnote ("frus:VOL/d5#d5-f2") names it.
 :
 : frus-tei 2 starts every footnote id with its own file's id ({file
 : id}-f{n}, an attachment's d35-a1-f1), so ids are unique on a page that
 : shows a document with its attachments, and are used as they are. Earlier
 : data repeated the parent's ids in each attachment (d96-f1..f3 in both
 : d96-a1.xml and d96-a2.xml); an id that does not start with its file's id
 : is qualified with it ("d96-a1-d96-f1"), so the page has no duplicates
 : with either encoding. A document's own ids, legacy "d5fn2" included, are
 : kept.
 :)
declare function config:footnote-id($node as node(), $id as xs:string) as xs:string {
    let $file := replace(document-uri(root($node)), "^.*/([^/]+)\.xml$", "$1")
    return
        if ($file = "" or (starts-with($id, $file) and not(matches(substring($id, string-length($file) + 1, 1), "[0-9]")))) then $id
        else $file || "-" || $id
};

(:~
 : Identifier of the FRUS volume a node belongs to ("frus1977-80v27"), read
 : from the collection path: the segment right below $config:frus-volumes.
 :
 : Not read from the division's frus-volume-id bibl, because a transform may
 : receive a fragment whose root no longer carries the teiHeader. Empty for
 : anything outside the FRUS collection, so models can use it as their
 : "is this FRUS?" test as well.
 :)
declare function config:volume-id($parameters as map(*)?, $node as node()?) as xs:string {
    substring-before(
        substring-after(config:source-uri($parameters, $node), "/" || $config:frus-volumes || "/"),
        "/"
    )
};

(:~ The FRUS History monograph (frus-history data package). :)
declare variable $config:frus-history-monograph := "/db/apps/frus-history/monograph/frus-history.xml";

(:~
 : The page an id of the FRUS History monograph is shown on, as a path below
 : /historicaldocuments/frus-history: a division as itself, the book's own id
 : as "", any other id (index anchor, footnote, index entry) as a fragment of
 : the division holding it ("chapter-11#b_1025"), as hsg-shell redirected
 : them. "range(a,b)" stands for a. Empty for an id the book does not have.
 :)
declare function config:frus-history-path($id as xs:string) as xs:string? {
    let $target :=
        if (starts-with($id, "range(")) then substring-before(substring-after($id, "range("), ",") else $id
    let $element := head(doc($config:frus-history-monograph)/id($target))
    return
        typeswitch ($element)
            case element(tei:div) return $target
            case element(tei:TEI) return ""
            case element() return $element/ancestor::tei:div[@xml:id][1]/@xml:id ! (. || "#" || $target)
            default return ()
};

(:~
 : App URL of a cross-reference inside the FRUS History monograph ("#b_1025",
 : "#range(b_7-start,b_7-end)", "#chapter-4"), or the empty sequence for any
 : other ref. Each division is a page of its own, so a bare fragment only
 : works for a target in the same division.
 :)
declare function config:frus-history-ref-uri($parameters as map(*)?, $node as element()) as xs:string? {
    if (starts-with($node/@target, "#") and config:source-uri($parameters, $node) = $config:frus-history-monograph) then
        config:frus-history-path(substring($node/@target, 2))
            ! string-join(($parameters?context-path || "/historicaldocuments/frus-history", .[. != ""]), "/")
    else
        ()
};

(:~
 : App URL of a FRUS cross-reference (a ref's @target), or the empty sequence
 : when the ref is not one: outside the FRUS collection, or a target that is
 : neither "#…" nor "frus…". Reference parity with hsg-shell's pmf:ref.
 :
 : frus-tei 2 writes every ref in one form, "frus:" followed by a path:
 : - "frus:frus1969-76v22": a volume
 : - "frus:frus1969-76v22/d13": a file (division, document, attachment)
 : - "frus:frus1969-76v22/d13#d13-f2": an id inside a file (a footnote, an
 :   index entry: "frus:VOL/index#in12")
 : - "frus:frus1969-76v22/pg35": a page break, person or term, by its id
 :   alone, without naming the file that holds it ("frus:VOL/p_ABC1")
 : config:frus-path turns the pointer into a page and fragment.
 :
 : The earlier forms are still read, so data from before frus-tei 2 links as
 : it did: "#d5" and "#d368-f2" in the same volume, "frus1977-80v26#d271"
 : and "frus1958-60v10p2" in another.
 :)
declare function config:frus-ref-uri($parameters as map(*)?, $node as element()) as xs:string? {
    let $volume := config:volume-id($parameters, $node)
    let $target := string($node/@target)
    let $path :=
        if ($volume = "") then
            ()
        else if (starts-with($target, "frus:")) then
            config:frus-path(substring($target, 6))
        else if (starts-with($target, "#")) then
            $volume || "/" || config:frus-id-path($volume, substring($target, 2))
        else if (starts-with($target, "frus") and contains($target, "#")) then
            let $other := substring-before($target, "#")
            return $other || "/" || config:frus-id-path($other, substring-after($target, "#"))
        else if (starts-with($target, "frus")) then
            $target
        else
            ()
    return
        $path ! ($parameters?context-path || "/historicaldocuments/" || .)
};

(:~
 : The path below /historicaldocuments/ for a frus: pointer with its prefix
 : removed ("frus1969-76v22/d13#d13-f2"), as frus-tei 2's prefixDefs
 : resolve it:
 : - an attachment has no page of its own, and is shown in place on the
 :   page of its document: "VOL/d35-a1" is "VOL/d35#d35-a1", a nested
 :   "VOL/d35-a1-a1" is "VOL/d35#d35-a1-a1", and "VOL/d35-a1#d35-a1-f2" is
 :   "VOL/d35#d35-a1-f2";
 : - a person or term named by its id alone ("VOL/p_ABC1") is a fragment of
 :   the page that lists it: the volume's persons or terms page, or wherever
 :   else the volume files its register (frus1873p1v1's correspondents);
 : - anything else (a division, a page break's id, "VOL/index#in12") is a
 :   path as it is. A page's URL is its page break's id ("pg747", see
 :   hsgapi:view-interior).
 : Only the person and term case looks anything up, and refs to them are
 : rare: an index page, with thousands of page and entry pointers, does no
 : lookup at all.
 :)
declare function config:frus-path($pointer as xs:string) as xs:string {
    let $volume := substring-before($pointer || "/", "/")
    let $rest := substring-after($pointer, "/")
    let $file := substring-before($rest || "#", "#")
    let $fragment := substring-after($rest, "#")
    return
        if ($file = "") then
            $volume
        else if (matches($file, "-a[0-9]+$")) then
            $volume || "/" || replace($file, "(-a[0-9]+)+$", "") || "#" || ($fragment[. != ""], $file)[1]
        else if ($fragment = "" and matches($file, "^[pt]_")) then
            let $page := (config:division-holding($volume, $file), if (starts-with($file, "p_")) then "persons" else "terms")[1]
            return $volume || "/" || $page || "#" || $file
        else
            $volume || "/" || $rest
};

(:~
 : The path below a volume for an id in it: a page id ("pg747",
 : "pg-seq-0543-map-1") or a division id as itself, and any other id as a
 : fragment of the division holding it ("d368-f2" -> "d368#d368-f2"). Ids
 : shaped like a document or chapter ("d5", "ch3") are divisions and skip
 : the lookup: they are most same-volume targets, and an index page can carry
 : thousands. An id not found in the volume is kept as it is.
 :)
declare %private function config:frus-id-path($volume as xs:string, $id as xs:string) as xs:string {
    if (matches($id, "^pg") or matches($id, "^(d|ch)[0-9]+$")) then
        $id
    else
        let $division := config:division-holding($volume, $id)
        return
            if (empty($division) or $division = $id) then $id
            else $division || "#" || $id
};

(:~
 : The id of the division page an element of a volume is rendered on: its
 : file's frus-division-id, or for an attachment, which is rendered inside
 : its document, the document's, followed up through nested attachments
 : (d297-a1-a1 to d297-a1 to d297). Empty when the volume has no element
 : with that id, or it sits in a file that is no division (the volume root).
 :)
declare %private function config:division-holding($volume as xs:string, $id as xs:string) as xs:string? {
    let $collection := $config:data-default || "/" || $volume
    let $element :=
        if (xmldb:collection-available($collection)) then head(collection($collection)/id($id)) else ()
    let $owner := config:attachment-owner(root($element)/tei:TEI, 20)
    return head($owner/tei:teiHeader//tei:bibl[@type = "frus-division-id"])[. != ""]/string()
};

(:~
 : The file an attachment's file is rendered in, through nested
 : attachments; a file that is no attachment is its own. Empty when an
 : attachment-source target does not resolve or the chain is deeper than
 : $depth. The same walk as hsg:attachment-owner, which this module cannot
 : import: templates/hsg.xqm imports this one.
 :)
declare %private function config:attachment-owner($tei as element(tei:TEI)?, $depth as xs:integer) as element(tei:TEI)? {
    let $target := head($tei/tei:teiHeader//tei:relatedItem[@type = "attachment-source"]/@target)
    return
        if (empty($target)) then
            $tei
        else if ($depth le 0) then
            ()
        else
            let $base := tokenize(util:collection-name($tei), "/")[. != ""]
            let $path := fold-left(tokenize($target, "/")[. != ""], $base, function($acc, $part) {
                if ($part = "..") then $acc[position() != last()] else ($acc, $part)
            })
            return config:attachment-owner(doc("/" || string-join($path, "/"))/tei:TEI, $depth - 1)
};

(:~
 : Base URI of the IIIF Image API service serving the FRUS page scans
 : (OP#1335). The same Cantaloupe instance the reference app's OpenSeadragon
 : viewer is hardcoded to (hsg-shell resources/scripts/app.js); kept here so
 : the ODD pb model, the pb-facsimile viewers and the facsimile page all
 : share one definition. Must end in "/": pb-facsimile concatenates
 : base-uri + facs verbatim.
 :)
declare variable $config:iiif-image-api as xs:string := "https://ci.history.state.gov/iiif/2/";

(:~
 : IIIF Image API identifier of the page scan a pb points to, relative to
 : $config:iiif-image-api ("frus%2Ffrus1981-88v05%2Ftiff%2F0347.tif"). The
 : image store lays FRUS scans out as frus/{volume}/tiff/{facs}.tif and the
 : Cantaloupe endpoint expects the path slashes percent-encoded (reference
 : parity: hsg-shell's app.js builds the identical identifier). Empty when
 : the pb carries no facs or the node is outside the FRUS collection (e.g.
 : an in-memory fragment), so models can predicate on it and fall back to a
 : plain page label.
 :)
declare function config:iiif-facs-id($parameters as map(*)?, $pb as element()) as xs:string? {
    let $volume := config:volume-id($parameters, $pb)
    return
        if ($volume != "" and $pb/@facs) then
            "frus%2F" || $volume || "%2Ftiff%2F" || $pb/@facs || ".tif"
        else
            ()
};

