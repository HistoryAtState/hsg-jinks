xquery version "3.1";

(:~
 : Alphabetical listings: one shared pattern for every A-Z list on the
 : site (countries, archives, chiefs of mission by country, travels and
 : visits destinations, people by name, the FRUS persons and terms
 : registers).
 :
 : - An A-Z bar of plain links that wraps. Letters with no entries stay in
 :   place, grayed out, so the bar has the same shape everywhere. On paged
 :   listings (people by name) the bar links to the letter pages and marks
 :   the current one.
 : - A heading per letter, with a thin rule under it.
 : - Unbulleted lists: name-only lists flow into CSS columns, groups kept
 :   whole ("columns"); annotated lists stay in one column with a hanging
 :   indent ("entries").
 : - A listing of fewer than $alpha:MIN-ENTRIES entries gets no bar.
 :
 : The markup is styled in resources/css/hsg-theme.css (".hsg-alpha").
 : This module has no imports, so the FRUS ODD's extension module
 : (modules/frus-ext.xqm) can import it for the registers' bar.
 :)
module namespace alpha="https://history.state.gov/ns/templates/alpha";

declare variable $alpha:LETTERS as xs:string+ :=
    string-to-codepoints("ABCDEFGHIJKLMNOPQRSTUVWXYZ") ! codepoints-to-string(.);

declare variable $alpha:MIN-ENTRIES := 40;

(:~
 : The letter a label files under: its first letter or digit, upper-cased,
 : with any accent removed ("Ōhira" files under O). Leading punctuation
 : (quotes, brackets) is skipped.
 :)
declare function alpha:letter($label as xs:string?) as xs:string {
    let $plain := replace(normalize-unicode(normalize-space($label), "NFD"), "\p{M}", "")
    let $start := replace($plain, "^[^\p{L}\p{N}]+", "")
    return upper-case(substring($start, 1, 1))
};

(:~
 : Groups list items by the letter of their text, keeping their order.
 : The items are expected sorted already; groups come out in A-Z order.
 :)
declare function alpha:groups($items as element(li)*) as map(*)* {
    for $item in $items
    group by $letter := alpha:letter(string($item))
    order by $letter
    return map { "letter": $letter, "items": $item }
};

(:~
 : The A-Z bar for one page's letter groups: each letter links to its
 : group's heading on the same page.
 :)
declare function alpha:nav($present as xs:string*) as element(nav) {
    alpha:nav($present, function($letter) { "#letter-" || $letter }, ())
};

(:~
 : The A-Z bar.
 :
 : @param $present the letters that have entries (upper case)
 : @param $href the link for a letter
 : @param $current the letter of the page being shown, on paged listings
 :)
declare function alpha:nav($present as xs:string*, $href as function(xs:string) as xs:string, $current as xs:string?) as element(nav) {
    <nav class="hsg-alpha-nav" aria-label="Jump to letter">
        <ul>
        {
            for $letter in $alpha:LETTERS
            return
                <li>
                {
                    if ($letter = $current) then
                        <a href="{$href($letter)}" aria-current="page">{$letter}</a>
                    else if ($letter = $present) then
                        <a href="{$href($letter)}">{$letter}</a>
                    else
                        <span class="hsg-alpha-nav__none">{$letter}<span class="usa-sr-only">, no entries</span></span>
                }
                </li>
        }
        </ul>
    </nav>
};

(:~
 : A listing grouped by letter: the bar (from $alpha:MIN-ENTRIES entries
 : up), then a section per letter with its heading and list.
 :
 : @param $groups map { "letter": "A", "items": element(li)* } per letter
 : @param $layout "columns" for name-only lists, "entries" for annotated ones
 : @param $level the letter headings' level: 2 under the page title, 3
 :        under a section's own h2
 :)
declare function alpha:listing($groups as map(*)*, $layout as xs:string, $level as xs:integer) as element()+ {
    let $entries := sum($groups ! count(?items))
    return (
        if ($entries ge $alpha:MIN-ENTRIES) then alpha:nav($groups ! ?letter) else (),
        <div class="hsg-alpha hsg-alpha--{$layout}">
        {
            for $group in $groups
            return
                <section class="hsg-alpha__group" id="letter-{$group?letter}">
                    {
                        element { "h" || $level } {
                            attribute class { "hsg-alpha__letter" },
                            $group?letter
                        }
                    }
                    <ul class="hsg-alpha__list">{$group?items}</ul>
                </section>
        }
        </div>
    )
};
