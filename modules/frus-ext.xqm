xquery version "3.1";

(:~
 : Extension functions the canonical FRUS ODD's processing models call.
 :
 : resources/odd/frus.odd is authored upstream (frus-tei-guidelines, vendored by
 : tools/sync-frus-guidelines.sh) and its models invoke a set of "ext:" helpers
 : that the consuming application is expected to supply -- the ODD deliberately
 : declares no xmlns:ext, leaving the prefix to be bound by the consumer's
 : resources/odd/configuration.xml, which is where this module is registered.
 :
 : Reachable from the compiled transforms: ext:get-division-subtype, which
 : hsg-jinks.odd's own index-division "list" and "item" models call
 : (OP#1539), and the ext:register-* helpers below, which its persons and
 : terms register models call.
 :
 : resources/odd/hsg-jinks.odd derives from frus.odd, and TEI Publisher's
 : odd:merge REPLACES a parent elementSpec wholesale when the child redeclares
 : it with models. hsg-jinks.odd redeclares every upstream spec carrying an ext:
 : call (div, title, anchor, note, item, list, ...), so upstream's other helper
 : calls never run.
 :
 : An unbound "ext" prefix is a STATIC XQuery error: it does not merely break
 : the affected element, it takes down the whole compiled transform module and
 : every page with it. When a guideline sync or a lifted guard makes another
 : ext: helper reachable, add it here in the same change.
 :)
module namespace ext="http://history.state.gov/ns/frus/odd-ext";

declare namespace tei="http://www.tei-c.org/ns/1.0";

import module namespace alpha="https://history.state.gov/ns/templates/alpha" at "templates/alpha.xqm";

(:~
 : The FRUS division subtype of the division containing $node, or "" when there
 : is none.
 :
 : Upstream's "item" models use this to detect index divisions, which render as
 : blocks rather than list items. FRUS carries the value as a teiHeader bibl
 : rather than an attribute -- the same idiom as modules/templates/hsg.xqm
 : ("index", "preface", "table-of-contents", "historical-document", ...).
 :
 : Each division is its own TEI document, so the nearest ancestor TEI is the one
 : to ask -- "[last()]" on the parenthesized (document-order) sequence, i.e. the
 : INNERMOST. That matters in modes that render a division inside its assembled
 : volume: there the outer TEI is the volume, whose header carries no
 : frus-division-subtype, and only the inner one answers. root($node) is the
 : fallback for a bare in-memory fragment with no ancestor TEI at all.
 :)
declare function ext:get-division-subtype($node as node()?) as xs:string {
    let $tei := ($node/ancestor-or-self::tei:TEI)[last()]
    return
        if ($tei) then
            normalize-space(($tei/tei:teiHeader//tei:bibl[@type = 'frus-division-subtype'])[1])
        else
            normalize-space((root($node)//tei:teiHeader//tei:bibl[@type = 'frus-division-subtype'])[1])
};

(:~
 : The persons and terms registers, grouped by letter like the site's other
 : alphabetical listings (modules/templates/alpha.xqm).
 :
 : A register is the "persons" or "terms" div of a volume's front matter.
 : Its entries come in one of three shapes, and none is reordered:
 : - one list whose items each wrap a list of the entries for one letter
 :   (frus1981-88v05): each wrapper is a group, as the TEI has it;
 : - one list per letter (frus1989-92v31), or
 : - one flat list (most volumes): a group starts wherever the letter of
 :   an entry differs from the one before it.
 : The letter of an entry is the first letter of its text, accents removed.
 :)

(:~ A list directly in a register div. :)
declare function ext:register-list($list as element(tei:list)) as xs:boolean {
    exists($list/parent::tei:div[@xml:id = ('persons', 'terms')])
};

(:~ An item that only wraps a list of entries, with no text of its own. :)
declare %private function ext:wrapper($item as element(tei:item)) as xs:boolean {
    exists($item/tei:list)
    and empty($item/node()[not(self::tei:list or self::tei:pb or self::text()[normalize-space() = ''])])
};

(:~ A register item that wraps one letter's list of entries. :)
declare function ext:register-group-item($item as element(tei:item)) as xs:boolean {
    exists($item/parent::tei:list[ext:register-list(.)]) and ext:wrapper($item)
};

(:~ A register entry, in a flat register list, that starts a letter group. :)
declare function ext:register-group-start($item as element(tei:item)) as xs:boolean {
    exists($item/parent::tei:list[ext:register-list(.)])
    and not(ext:wrapper($item))
    and ext:register-letter($item) ne ext:register-letter($item/preceding-sibling::tei:item[1])
};

(:~ The entries of the group $item starts or wraps, in order. :)
declare function ext:register-group-entries($item as element(tei:item)) as element(tei:item)* {
    if (ext:wrapper($item)) then
        $item/tei:list/tei:item
    else
        ext:register-run($item, ext:register-letter($item))
};

(:~
 : The entries after $item that share its letter, up to the first that
 : does not. Walks one sibling at a time, so a group costs its own size,
 : not the length of the rest of the list.
 :)
declare %private function ext:register-run($item as element(tei:item), $letter as xs:string) as element(tei:item)* {
    let $next := $item/following-sibling::tei:item[1]
    return
        if (exists($next) and not(ext:wrapper($next)) and ext:register-letter($next) eq $letter) then
            ($next, ext:register-run($next, $letter))
        else
            ()
};

(:~
 : The letter a register item files under; a wrapper's is the one most of
 : its entries share.
 :
 : Volumes differ in where they file a name with a lower-case particle:
 : one files "al-Daftari" under D and "de Gaulle" under G, another files
 : "de Gaulle" under D. So in the persons register an entry whose first
 : letter and first capital differ takes whichever continues the entry
 : before it, and its capital when neither does.
 :)
declare function ext:register-letter($item as element(tei:item)?) as xs:string {
    if (empty($item)) then ""
    else
        let $register := $item/ancestor::tei:div[@xml:id = ('persons', 'terms')][1]
        return
            if (exists($register) and request:exists()) then
                ext:register-letters($register)(util:node-id($item))
            else
                ext:register-letter-of($item, ext:register-letter-candidates#1, ext:register-letter#1)
};

(:~
 : The letter of $item, given how to find an item's letter candidates and
 : a wrapped entry's letter.
 :)
declare %private function ext:register-letter-of($item as element(tei:item),
        $candidates-of as function(element(tei:item)?) as xs:string*,
        $letter-of as function(element(tei:item)) as xs:string?) as xs:string? {
    if (ext:wrapper($item)) then
        (: the letter most of its entries share: a first entry such as
           "4-H Clubs" does not name the group :)
        let $letters := $item/tei:list/tei:item ! $letter-of(.)
        return (
            for $letter in distinct-values($letters)
            order by count($letters[. = $letter]) descending
            return $letter
        )[1]
    else
        let $candidates := $candidates-of($item)
        let $before := $candidates-of($item/preceding-sibling::tei:item[1])
        return ($candidates[. = $before], $candidates[last()])[1]
};

(:~
 : Every item's letter in a register, by util:node-id. The page asks for an
 : entry's letter many times over (its group, the group start after it, the
 : group ids, the A-Z bar), and each answer took the candidates of the entry
 : and the one before it: about 12 candidate computations per entry. Here each
 : entry's candidates are worked out once, then every letter, wrappers after
 : the entries they wrap. Built once per request and kept as a request
 : attribute, like ext:register-records.
 :)
declare %private function ext:register-letters($register as element(tei:div)) as map(*) {
    let $attr := "hsg-register-letters-" || util:hash(document-uri(root($register)) || "#" || $register/@xml:id, "md5")
    let $cached := request:get-attribute($attr)
    return
        if ($cached instance of map(*)) then
            $cached
        else
            let $items := $register//tei:item
            let $candidates := map:merge($items ! map:entry(util:node-id(.), array { ext:register-letter-candidates(.) }))
            let $candidates-of := function($item as element(tei:item)?) as xs:string* {
                if (empty($item)) then () else $candidates(util:node-id($item))?*
            }
            let $entries := map:merge(
                $items[not(ext:wrapper(.))] ! map:entry(util:node-id(.), ext:register-letter-of(., $candidates-of, function($i) { () }))
            )
            let $letters := fold-left(reverse($items[ext:wrapper(.)]), $entries, function($letters, $wrapper) {
                map:put($letters, util:node-id($wrapper),
                    ext:register-letter-of($wrapper, $candidates-of, function($i) { $letters(util:node-id($i)) }))
            })
            return (request:set-attribute($attr, $letters), $letters)
};

(:~
 : The start of an entry's text: enough to file it, and much cheaper than
 : the whole text of a long entry.
 :)
declare %private function ext:register-entry-start($item as element(tei:item)) as xs:string {
    normalize-space(substring(string-join(($item//text())[position() le 6], ""), 1, 120))
};

(:~ An entry's first letter and, in the persons register, its first capital's. :)
declare %private function ext:register-letter-candidates($item as element(tei:item)?) as xs:string* {
    if (empty($item) or ext:wrapper($item)) then ()
    else
        let $text := ext:register-entry-start($item)
        let $from-capital := replace($text, "^[^\p{Lu}]+", "")
        return distinct-values((
            alpha:letter($text),
            if ($item/ancestor::tei:div[@xml:id = 'persons'] and $from-capital != "") then alpha:letter($from-capital) else ()
        ))
};

(:~
 : The id of a group's heading: "letter-A", so the A-Z bar can link to it.
 : A letter that heads a second group in the same register (an entry out
 : of order) gets "letter-A-2" there, keeping ids unique.
 :
 : Only earlier entries that can file under the letter at all are looked
 : at closely: those starting with it, and those starting with a
 : lower-case particle or a letter outside A-Z. Working out the group
 : starts of a whole register for every heading made a 374-entry register
 : take six seconds.
 :)
declare function ext:register-group-id($item as element(tei:item)) as xs:string {
    let $letter := ext:register-letter($item)
    let $earlier :=
        if (ext:wrapper($item)) then
            $item/preceding-sibling::tei:item[ext:wrapper(.)][ext:register-letter(.) = $letter]
        else
            let $div := $item/ancestor::tei:div[@xml:id = ('persons', 'terms')][1]
            for $entry in $div/tei:list/tei:item[. << $item][not(ext:wrapper(.))]
            let $first := substring(ext:register-entry-start($entry), 1, 1)
            where (upper-case($first) = $letter or not(matches($first, "[A-Z]")))
                and ext:register-group-start($entry) and ext:register-letter($entry) = $letter
            return $entry
    return "letter-" || $letter || (if (exists($earlier)) then "-" || count($earlier) + 1 else "")
};

(:~
 : The A-Z bar above a register: on its first list only, and only when the
 : register has $alpha:MIN-ENTRIES entries or more. Every entry belongs to
 : a group of its own letter, so the letters present are the entries'.
 :)
declare function ext:register-nav($list as element(tei:list)) as element(nav)? {
    let $div := $list/parent::tei:div
    let $items := $div/tei:list/tei:item
    let $entries := ($items[not(ext:wrapper(.))], $items[ext:wrapper(.)]/tei:list/tei:item)
    return
        if ($list is $div/tei:list[1] and count($entries) ge $alpha:MIN-ENTRIES) then
            alpha:nav(distinct-values($entries ! ext:register-letter(.)))
        else
            ()
};

(:~
 : The page breaks between an index entry and the one before it (OP#1636).
 : A list passes only its items (a page break directly in a "ul" would be
 : invalid HTML), so a register's page breaks were dropped; each now opens
 : the first entry on its page, where its "[Page N]" link floats right as it
 : does in prose.
 :)
declare function ext:page-breaks-before($item as element(tei:item)) as element(tei:pb)* {
    let $list := $item/parent::tei:list
    return
        if (empty($list/tei:pb)) then
            ()
        else if (request:exists()) then
            ext:page-breaks-by-item($list)(generate-id($item))
        else
            $item/preceding-sibling::tei:pb[following-sibling::tei:item[1] is $item]
};

(:~
 : The page breaks before each item of a list, by generate-id of the item:
 : those since the item before it. Asking each item's preceding page breaks
 : which item follows them read every following sibling of every page break,
 : once an item: 4.9 seconds for frus1952-54v11p2's index, whose list has
 : 2,639 entries and 36 page breaks. One pass over the list instead, once per
 : request, kept as a request attribute like ext:register-letters.
 :)
declare %private function ext:page-breaks-by-item($list as element(tei:list)) as map(*) {
    let $attr := "hsg-page-breaks-" || generate-id($list)
    let $cached := request:get-attribute($attr)
    return
        if ($cached instance of map(*)) then
            $cached
        else
            let $byItem := fold-left($list/(tei:item | tei:pb), map { "pending": (), "items": map {} },
                function($acc as map(*), $child as element()) {
                    if ($child instance of element(tei:pb)) then
                        map:put($acc, "pending", ($acc?pending, $child))
                    else if (exists($acc?pending)) then
                        map { "pending": (), "items": map:put($acc?items, generate-id($child), $acc?pending) }
                    else
                        $acc
                }
            )?items
            return (request:set-attribute($attr, $byItem), $byItem)
};

(:~
 : The id a register entry is linked by (OP#1624): a document's
 : person and term links point at persons#p_RR_1, terms#t_ABM_1, the ids
 : of the structured entries in the register's standOff (listPerson/person,
 : list/item), while the entries shown are a separate hand-ordered list.
 : An entry whose name points at its record (persName or term with
 : @sameAs="#p_RR_1", as the legacy frus TEI's xml:id there would convert
 : to) takes that id. Otherwise, as in frus-tei today, where the shown
 : entries carry no ids, it takes the id of the standOff record whose name
 : (persName, or term) matches the entry's bold lead-in, compared without
 : case, spaces or punctuation; "" when no record, or more than one,
 : matches.
 :)
declare function ext:register-entry-id($item as element(tei:item)) as xs:string {
    let $register := $item/ancestor::tei:div[@xml:id = ('persons', 'terms')][1]
    let $lead := ($item/tei:hi)[1]
    let $pointer := substring-after(($lead//(tei:persName | tei:term)/@sameAs)[1], '#')
    return
        if (empty($register) or empty($lead) or exists($item/tei:list)) then ""
        else
            let $records := ext:register-records($register)
            return
                if ($pointer ne '' and map:contains($records?ids, $pointer)) then $pointer
                else
                    let $ids := $records?by-key(ext:register-key($lead))
                    return if (count($ids) eq 1) then $ids else ""
};

declare %private function ext:register-key($name as node()) as xs:string {
    lower-case(replace(string($name), "[\s\p{P}]+", ""))
};

(:~
 : What ext:register-entry-id looks up in the volume's standOff: "ids", every
 : xml:id in it, and "by-key", for each name key, the ids of the records with
 : a name (persName, or term) that has it. Looking each entry up directly cost
 : about N² key computations for the names, 100,000 for a 300-entry persons
 : register, and a range-index query of about 2 ms per entry for a pointer;
 : each took about half of its page's time. The maps are built once per
 : request and kept as a request attribute, so they are never stale after a
 : publish; outside a request they are built for each call.
 :)
declare %private function ext:register-records($register as element(tei:div)) as map(*) {
    let $attr := "hsg-register-records-" || util:hash(document-uri(root($register)) || "#" || $register/@xml:id, "md5")
    let $cached := if (request:exists()) then request:get-attribute($attr) else ()
    return
        if ($cached instance of map(*)) then
            $cached
        else
            let $persons := $register/@xml:id = 'persons'
            let $records :=
                if ($persons) then
                    root($register)//tei:standOff//tei:person
                else
                    root($register)//tei:standOff//tei:item[@xml:id]
            let $map := map {
                "ids": map:merge(root($register)//tei:standOff//*/@xml:id ! map:entry(string(.), true())),
                "by-key": map:merge(
                    for $record in $records
                    let $names := if ($persons) then $record/tei:persName else $record/tei:term
                    for $key in distinct-values($names ! ext:register-key(.))
                    group by $key
                    return map:entry($key, $record ! string(@xml:id))
                )
            }
            return (
                if (request:exists()) then request:set-attribute($attr, $map) else (),
                $map
            )
};

(:~
 : A supplementary division (OP#1625): one that is not part of the
 : printed volume's run of pages, so it shows no "[Page N]" facsimile
 : links and the landing page's Open button passes it by. A press
 : release (frus-division-subtype "press-release") is a separate sheet
 : issued with the volume; an errata list ("errata") was inserted after
 : printing; "About the Digital Edition" was never printed. The last has
 : no subtype of its own (it shares "about-frus-series" with About the
 : Series), so it is known by its division id.
 :
 : $node is the division's document or any node in it.
 :)
declare function ext:supplementary-division($node as node()?) as xs:boolean {
    let $tei := (($node/ancestor-or-self::tei:TEI)[last()], root($node)/tei:TEI)[1]
    let $bibls := $tei/tei:teiHeader//tei:bibl
    return
        normalize-space(($bibls[@type = 'frus-division-subtype'])[1]) = ('press-release', 'errata')
        or normalize-space(($bibls[@type = 'frus-division-id'])[1]) = 'about-the-digital-edition'
};
