xquery version "3.1";

(:~
 : Templating functions for the Foreign Relations Ebooks page (OP#1293).
 :
 : Ports hsg-shell's fh:volumes-with-ebooks / fh:frus-ebooks-catalog /
 : fh:frus-history-ebook-entry (modules/frus-html.xqm) plus their app.xqm
 : helpers (app:bytes-to-readable, app:format-date-month-long-day-year) to
 : this repo's jinks templating conventions and the frus-tei encoding,
 : where a volume's ebook relatedItems live in the volume root document's
 : teiHeader/notesStmt rather than in a monolithic volume file.
 :)
module namespace ebooks="https://history.state.gov/ns/templates/frus-ebooks";

declare namespace tei="http://www.tei-c.org/ns/1.0";
declare namespace xi="http://www.w3.org/2001/XInclude";

import module namespace volumes="https://history.state.gov/ns/frus-volumes" at "../frus-volumes.xqm";

(:~
 : Database path of the frus-history monograph, published by the separately
 : installed frus-history data package. The catalog's monograph entry is
 : gated on this document's availability (see ebooks:frus-history-entry),
 : so an instance without the package just renders the volume list.
 :)
declare variable $ebooks:frus-history-monograph := "/db/apps/frus-history/monograph/frus-history.xml";

(:~
 : Resolve one fragment of a volume header by name (titleStmt, seriesStmt,
 : publicationStmt): inline at the chapter/compilation level, but xincluded
 : from the volume's shared *_includes.xml at the volume-root level
 : (frus-unbound-alpha), where plain descendant steps don't see across the
 : unexpanded xi:include. Local copy of hsg:resolve-include
 : (modules/templates/hsg.xqm), which is %private there.
 :)
declare %private function ebooks:resolve-include($header as element()?, $name as xs:string) as element()? {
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
 : Every volume root that carries a volume-scoped epub relatedItem.
 : Reference parity with fh:volumes-with-ebooks, with the v2 twist that a
 : volume's notesStmt also carries relatedItems for *associated files*
 : (frus1958-60v05mSupp has one type="pdf" entry per microfiche document),
 : told apart from the volume's own ebook solely by @corresp pointing at
 : the volume id -- the same gate hsg:volume-ways-to-explore and
 : hsg-shell's fh:exists-epub apply.
 :
 : Only a volume's main file carries these (see frus-volumes.xqm).
 :)
declare function ebooks:volumes-with-ebooks() as element(tei:TEI)* {
    for $vol in volumes:roots()
    where exists($vol/tei:teiHeader//tei:notesStmt/tei:relatedItem[@type eq "epub"][@corresp = "#" || $vol/@xml:id])
    return $vol
};

(:~
 : Format a byte count the way hsg-shell's app:bytes-to-readable does: over
 : 1,000,000 bytes as N.NNmb, over 1,000 as Nkb (same rounding). The
 : sub-kilobyte fallback returns the raw count instead of the reference's
 : empty sequence, so a link label can never end up as "EPUB ()".
 :)
declare %private function ebooks:bytes-to-readable($bytes as xs:integer?) as xs:string {
    if (empty($bytes)) then 'unknown'
    else if ($bytes gt 1000000) then (round($bytes div 10000) div 100) || 'mb'
    else if ($bytes gt 1000) then round($bytes div 1000) || 'kb'
    else $bytes || ' bytes'
};

(:~
 : "December 8, 2020"-style date, ported from app:format-date-month-long-day-year.
 : The v2 relatedItem publication dates are dateTimes with a timezone
 : (e.g. 2020-12-08T15:19:49.000Z), so dateTime and date are both handled,
 : normalized to UTC first -- same as the reference helper.
 :)
declare function ebooks:format-date-month-long-day-year($date) as xs:string {
    typeswitch($date)
    case xs:dateTime return
        $date
        => adjust-dateTime-to-timezone(xs:dayTimeDuration("PT0H"))
        => format-dateTime('[MNn] [D], [Y0001]', 'en', (), 'US')
    case xs:date return
        $date
        => adjust-date-to-timezone(xs:dayTimeDuration("PT0H"))
        => format-date('[MNn] [D], [Y0001]', 'en', (), 'US')
    default return
        if ($date castable as xs:dateTime) then
            ebooks:format-date-month-long-day-year(xs:dateTime($date))
        else if ($date castable as xs:date) then
            ebooks:format-date-month-long-day-year(xs:date($date))
        else
            error(xs:QName('ebooks:format-date'), 'Could not recognise "' || $date || '" as a date')
};

(:~
 : One download of an ebook entry: its button label ("EPUB (767kb)") and
 : URL. The empty sequence when the volume has no such format, so the
 : entry omits that button instead of linking nowhere (the reference
 : renders both buttons unconditionally).
 :)
declare %private function ebooks:download($item as element(tei:relatedItem)?, $label as xs:string) as map(*)? {
    if (empty($item)) then ()
    else
        map {
            "label": $label || " (" || ebooks:bytes-to-readable(($item//tei:measure/@quantity)[1] ! xs:integer(.)) || ")",
            "href": ($item//tei:ref/@target/string())[1]
        }
};

(:~
 : The catalog entries for templates/pages/historicaldocuments/ebooks.html:
 : one map per volume with an epub, ordered by volume id, then the FRUS
 : History monograph when its package is installed. Each map carries the
 : entry's id (also its path below /historicaldocuments), its title as
 : nodes, cover image URL and alt text, the formatted last-updated date and
 : an array of downloads (ebooks:download).
 :
 : Volume titles come from the resolved seriesStmt (the volume root
 : xincludes it; see ebooks:resolve-include), joined like hsg-shell's
 : fh:frus-ebooks-catalog: the italic series title, then sub-series,
 : volume number and volume joined with ", ". Empty parts are left out, so
 : a volume without a number reads "..., 1861, At the Commencement", not
 : "1861, , At" as in hsg-shell.
 :)
declare function ebooks:catalog-entries() as map(*)* {
    (
        for $vol in ebooks:volumes-with-ebooks()
        let $vol-id := $vol/@xml:id/string()
        let $seriesStmt := ebooks:resolve-include($vol/tei:teiHeader, 'seriesStmt')
        let $title-series := normalize-space($seriesStmt/tei:title[@type eq "series"][1])
        let $title-rest := string-join(
            $seriesStmt/tei:title[@type = ("sub-series", "volume-number", "volume")][not(normalize-space(.) eq "")] ! normalize-space(.), ", ")
        let $related := $vol/tei:teiHeader//tei:notesStmt/tei:relatedItem[@corresp = "#" || $vol-id]
        let $epub := ($related[@type eq "epub"])[1]
        let $mobi := ($related[@type eq "mobi"])[1]
        order by $vol-id
        return map {
            "id": $vol-id,
            "title": (<em>{$title-series}</em>, ", " || $title-rest),
            "cover": "https://static.history.state.gov/frus/" || $vol-id || "/covers/" || $vol-id || "-thumb.jpg",
            "cover-alt": "Book cover of " || $title-series || ", " || $title-rest,
            "updated": ebooks:format-date-month-long-day-year(($epub//tei:date/@when)[1]),
            "downloads": array { ebooks:download($epub, "EPUB"), ebooks:download($mobi, "Mobi") }
        },
        ebooks:frus-history-entry()
    )
};

(:~
 : The FRUS History monograph's catalog entry, as in hsg-shell's
 : fh:frus-history-ebook-entry, with a PDF download besides EPUB and Mobi.
 : The empty sequence when the frus-history package is not installed, so
 : the catalog and its count simply leave it out.
 :)
declare %private function ebooks:frus-history-entry() as map(*)? {
    if (not(doc-available($ebooks:frus-history-monograph))) then ()
    else
        let $book := doc($ebooks:frus-history-monograph)
        let $related := $book//tei:relatedItem
        let $epub := ($related[@type eq "epub"])[1]
        return map {
            "id": "frus-history",
            "title": ($book//tei:title[@type eq 'complete'])[1]/node() ! ebooks:title-html(.),
            "cover": "https://static.history.state.gov/frus-history/covers/frus-history-thumb.png",
            "cover-alt": "Book cover of the FRUS History monograph",
            "updated": ebooks:format-date-month-long-day-year(($epub//tei:date/@when)[1]),
            "downloads": array {
                ebooks:download($epub, "EPUB"),
                ebooks:download(($related[@type eq "mobi"])[1], "Mobi"),
                ebooks:download(($related[@type eq "pdf"])[1], "PDF")
            }
        }
};

(:~ Minimal inline rendering of the monograph title: italic hi as <em>,
 : any other markup flattened to its text. :)
declare %private function ebooks:title-html($node as node()) {
    typeswitch ($node)
    case text() return $node
    case element(tei:hi) return <em>{$node/node() ! ebooks:title-html(.)}</em>
    case element() return $node/node() ! ebooks:title-html(.)
    default return ()
};
