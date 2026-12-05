xquery version "3.1";

module namespace tags="https://history.state.gov/ns/templates/tags";

declare namespace tei="http://www.tei-c.org/ns/1.0";

import module namespace hsg="https://history.state.gov/ns/templates/hsg" at "hsg.xqm";
import module namespace volumes="https://history.state.gov/ns/frus-volumes" at "../frus-volumes.xqm";

(:~
 : Ported from hsg-shell's tags-html.xqm (not its %templates:wrap machinery,
 : which Jinks doesn't use -- same porting discipline #1096 applied to
 : pocom-html.xqm). Unlike hsg-shell, there is no external "tagged-resources"
 : study registry to join against (confirmed absent from the reference
 : implementation during #1101's research) -- tag assignments are read
 : directly from teiHeader tei:keywords[@scheme=SCHEME]/tei:term on FRUS
 : volumes and Secretary of State biographies, exactly as hsg-shell main
 : itself already does.
 :
 : The taxonomy itself is the #1177 conversion's stored TEI document (native
 : tei:taxonomy/tei:category/tei:catDesc), not the bespoke source format --
 : must stay a real stored document (see tools/convert-taxonomy.xql's own
 : doc comment for why an in-memory/detached version is unsafe).
 :)
declare variable $tags:SCHEME := "https://history.state.gov/tags";
declare variable $tags:TAXONOMY_DOC := "/db/apps/hsg-jinks/data/tags/taxonomy.xml";
declare variable $tags:SECRETARY_BIOS_COL := "/db/apps/other-publications/secretary-bios";

(:~ The tag keywords of the FRUS volumes, from their main files (see frus-volumes.xqm). :)
declare %private function tags:frus-keywords() as element(tei:keywords)* {
    volumes:roots()/tei:teiHeader//tei:keywords[@scheme eq $tags:SCHEME]
};

(:~ The tag keywords of the Secretary of State biographies. :)
declare %private function tags:secretary-keywords() as element(tei:keywords)* {
    collection($tags:SECRETARY_BIOS_COL)//tei:keywords[@scheme eq $tags:SCHEME]
};

(:~ Resolve a taxonomy id to its tei:category element, or the empty sequence if unknown. :)
declare function tags:taxonomy-entry($tagId as xs:string?) as element(tei:category)? {
    if (empty($tagId)) then ()
    else doc($tags:TAXONOMY_DOC)//tei:category[@xml:id eq $tagId]
};

declare function tags:taxonomy-label($tagId as xs:string?) as xs:string? {
    tags:taxonomy-entry($tagId)/tei:catDesc/tei:term/string()
};

(:~
 : The Tags subsection list (OP#1608), as hsg-shell's Tags panel had
 : it: the landing page, the three top-level categories and the full
 : taxonomy. A tag page marks the top-level category it is filed under.
 :)
declare function tags:subsection-nav($context as map(*)) as element(nav) {
    let $tagId := $context?request?parameters?tagId
    let $top := (tags:taxonomy-entry($tagId)/ancestor-or-self::tei:category)[1]/@xml:id/string()
    return
        hsg:subsection-nav($context, "tags", "Tags", (
            ["Overview", "tags"],
            ["People", "tags/people"],
            ["Places", "tags/places"],
            ["Topics", "tags/topics"],
            ["Full Taxonomy", "tags/all"]
        ), $top ! ("tags/" || .))
};

(:~ Total number of taxonomy subjects (categories + tags), for the landing page's live count. :)
declare function tags:tag-count() as xs:integer {
    count(doc($tags:TAXONOMY_DOC)//tei:category)
};

(:~ How many distinct documents these keywords come from. :)
declare %private function tags:document-count($keywords as element(tei:keywords)*) as xs:integer {
    count(distinct-values($keywords/root(.)/tei:TEI/@xml:id))
};

(:~
 : Landing-page narrative (#1174), ported verbatim from the reference site's
 : /tags text (curly quotes and all) with the reference's hardcoded counts
 : replaced by live counts -- PR #19 review:
 : the first draft substituted a "usa-summary-box" + bullet list that matched
 : nothing on the reference site and dropped two of its three paragraphs
 : along with several inline links; this replaces that with the actual
 : reference wording and every one of its links (People/Places/Topics/full
 : taxonomy, the Secretaries biographies list, and the FRUS series itself).
 :)
declare function tags:landing-intro($context as map(*)) as element(p)+ {
    let $cp := $context?context-path
    let $frus := tags:frus-keywords()
    let $bios := tags:secretary-keywords()
    return (
        <p>The Office of the Historian&#x2019;s &#x201C;Subject Taxonomy of the History of U.S.
            Foreign Relations&#x201D; covers {tags:tag-count()}
            subjects, organized into three major sections: <a href="{$cp}/tags/people">People</a>, <a href="{$cp}/tags/places">Places</a>, and <a href="{$cp}/tags/topics">Topics</a>. Drill into
            one of these sections, or view <a href="{$cp}/tags/all">the full
                taxonomy</a>.</p>,
        <p>The taxonomy has been applied to a small but growing segment of the
            resources on the Office of the Historian&#x2019;s website: {tags:document-count($bios)}
            <a href="{$cp}/departmenthistory/people/secretaries"> biographies of the
                Secretaries of State</a> and {tags:document-count($frus)} volumes from the <a href="{$cp}/historicaldocuments">
                <em>Foreign Relations of the United States</em>
            </a> series.</p>,
        <p>With {format-number(count(($frus, $bios)/tei:term), "#,###")} tags applied to
            date, this growing resource exposes connections across the accumulated
            knowledge of the Office of the Historian.</p>
    )
};

(:~ The documents whose keywords name exactly this id (not descendant-inclusive). :)
declare %private function tags:tagged($keywords as element(tei:keywords)*, $tagId as xs:string) as element(tei:TEI)* {
    $keywords[tei:term = $tagId]/root(.)/tei:TEI
};

(:~ An entry's own id plus every descendant category/tag id -- the set a parent's hit-count aggregates over. :)
declare function tags:descendant-ids($entry as element(tei:category)) as xs:string* {
    ($entry/@xml:id/string(), $entry//tei:category/@xml:id/string())
};

(:~
 : Descendant-inclusive hit count: how many of the tag assignments $terms
 : name this entry's own id or any id beneath it. Mirrors hsg-shell's
 : tags:descend hit-count computation.
 :
 : $terms is a materialized sequence filtered here, not a predicate chained
 : onto a path over two unioned collection() results: eXist was observed
 : to silently drop matches in that chained form.
 :)
declare function tags:hit-count($entry as element(tei:category), $terms as element(tei:term)*) as xs:integer {
    let $ids := tags:descendant-ids($entry)
    return count($terms[. = $ids])
};

(:~
 : Immediate child categories/tags with their own descendant-inclusive hit
 : counts, for drill-down rendering. The terms are counted per id once, and
 : each child sums its ids' counts, rather than comparing every term with
 : every id of every child (OP#1629). Children come in the taxonomy's own
 : order, as on hsg-shell: for Secretaries of State and Presidents that is
 : chronological, which the pages' intros promise (OP#1622).
 :)
declare function tags:children-with-counts($entry as element(tei:category), $terms as element(tei:term)*) as map(*)* {
    let $counts := map:merge(
        for $term in $terms
        group by $id := string($term)
        return map:entry($id, count($term))
    )
    for $child in $entry/tei:category
    return map {
        "entry": $child,
        "count": sum(tags:descendant-ids($child) ! ($counts(.), 0)[1])
    }
};

(:~
 : Render a catDesc/tei:p's mixed content: text passes through, tei:ptr
 : cross-references resolve to /tags/{id} links (target is "#id", TEI-style),
 : tei:ref (converted from the one hand-authored <a href> in the source)
 : passes through as an external link.
 :)
declare function tags:prose-html($nodes as node()*, $context as map(*)) as node()* {
    for $n in $nodes
    return
        typeswitch ($n)
            case text() return $n
            case element(tei:ptr) return
                let $target := substring-after($n/@target, "#")
                return <a href="{$context?context-path}/tags/{$target}">{tags:taxonomy-label($target)}</a>
            case element(tei:ref) return
                <a href="{$n/@target}">{tags:prose-html($n/node(), $context)}</a>
            default return
                tags:prose-html($n/node(), $context)
};

declare function tags:definition-html($entry as element(tei:category), $context as map(*)) as element(p)? {
    let $p := $entry/tei:catDesc/tei:p
    return
        if (exists($p)) then
            <p>{tags:prose-html($p/node(), $context)}</p>
        else ()
};

(:~ Recursive nested list of the entire taxonomy tree, for /tags/all. No counts -- a full-tree listing, not an aggregation view. :)
declare function tags:all-taxonomy-html($context as map(*)) as element(ul) {
    <ul class="usa-list">
        {
            for $entry in doc($tags:TAXONOMY_DOC)//tei:taxonomy/tei:category
            return tags:taxonomy-entry-html($entry, $context)
        }
    </ul>
};

declare %private function tags:taxonomy-entry-html($entry as element(tei:category), $context as map(*)) as element(li) {
    let $id := $entry/@xml:id/string()
    return
        <li>
            <a href="{$context?context-path}/tags/{$id}">{$entry/tei:catDesc/tei:term/string()}</a>
            {
                let $def := $entry/tei:catDesc/tei:p
                return
                    if (exists($def)) then
                        <span class="tags-definition"><em> — {tags:prose-html($def/node(), $context)}</em></span>
                    else ()
            }
            {
                if (exists($entry/tei:category)) then
                    <ul class="usa-list">
                        { for $child in $entry/tei:category return tags:taxonomy-entry-html($child, $context) }
                    </ul>
                else ()
            }
        </li>
};

(:~
 : Sole coupling point back into the historicaldocuments section (named in
 : #1101's own epic description, not its own ticket): a FRUS volume-landing
 : page's own tei:keywords terms, linked to their /tags/{id} pages. Mirrors
 : hsg-shell's tags:load-tags/tags:list-tags/frus:hide-tags-if-empty trio,
 : collapsed into one function since this templating engine has no
 : %templates:wrap equivalent -- renders nothing (not an empty panel) when
 : the volume carries no tags the taxonomy defines.
 :
 : Shown in the right sidebar as a USWDS in-page navigation list, with
 : hsg-shell's intro text (Figma node 4298-66246, OP#1478). Same server-side
 : in-page navigation markup as hsg:division-asides, for the same reasons.
 :)
declare function tags:volume-tags-panel($context as map(*)) as element(nav)? {
    let $doc := $context?doc?content
    (: Only terms the taxonomy defines: an unknown one has neither a label
       nor a tag page (lgbtq-rights on frus1981-88v41 is commented out
       upstream). :)
    let $terms := distinct-values($doc//tei:keywords[@scheme eq $tags:SCHEME]/tei:term)
        [exists(tags:taxonomy-entry(.))]
    return
        if (empty($terms)) then ()
        else
            <nav aria-labelledby="volume-tags-heading" class="tags-panel">
                <h2 class="usa-in-page-nav__heading" id="volume-tags-heading"><pb-i18n key="tags.panel-heading">Tags</pb-i18n></h2>
                <p>This volume has been tagged with the following entries from the
                    <a href="{$context?context-path}/tags">Subject Taxonomy of the History of U.S. Foreign Relations</a>.
                    Follow the links to find more resources on each subject:</p>
                <ul class="usa-in-page-nav__list">
                    {
                        for $term in $terms
                        let $label := tags:taxonomy-label($term)
                        order by $label
                        return
                            <li class="usa-in-page-nav__item usa-in-page-nav__item--primary">
                                <a href="{$context?context-path}/tags/{$term}" title="Resources tagged {$label}">{$label}</a>
                            </li>
                    }
                </ul>
            </nav>
};

(:~
 : Browse page for one taxonomy entry (#1176). Three states, mirroring
 : hsg-shell's tags:show-tag: direct hits (tagged secretaries and/or FRUS
 : volumes for this exact id, plus a child drill-down if the entry has
 : children); "dig deeper" (no direct hits, but a descendant id does --
 : recursive descendant-inclusive drill-down); empty (nothing tagged
 : anywhere beneath this id).
 :)
declare function tags:show-tag($context as map(*)) as element(div) {
    let $tagId := $context?request?parameters?tagId
    let $entry := tags:taxonomy-entry($tagId)
    let $frus := tags:frus-keywords()
    let $bios := tags:secretary-keywords()
    let $secretaries := tags:tagged($bios, $tagId)
    let $volumes := tags:tagged($frus, $tagId)
    let $terms := ($frus/tei:term, $bios/tei:term)
    let $children := tags:children-with-counts($entry, $terms)
    return
        <div>
            <h1>{$entry/tei:catDesc/tei:term/string()}</h1>
            {tags:definition-html($entry, $context)}
            {
                if (exists($secretaries) or exists($volumes)) then
                    (
                        if (exists($secretaries)) then
                            <div class="tags-resources">
                                <h2>Biographies of the Secretaries of State ({count($secretaries)})</h2>
                                <ul class="usa-collection">
                                    {
                                        for $bio in $secretaries
                                        order by $bio/tei:teiHeader//tei:titleStmt/tei:title[@type eq 'short']
                                        return
                                            <li class="usa-collection__item">
                                                <a href="{$context?context-path}/departmenthistory/people/{$bio/@xml:id}">
                                                    {$bio/tei:teiHeader//tei:titleStmt/tei:title[@type eq 'short']/string()}
                                                </a>
                                            </li>
                                    }
                                </ul>
                            </div>
                        else (),
                        if (exists($volumes)) then
                            <div class="tags-resources">
                                <h2><em>Foreign Relations</em> volumes ({count($volumes)})</h2>
                                <ul class="usa-collection">
                                    {
                                        for $vol in $volumes
                                        order by $vol/@xml:id
                                        return
                                            <li class="usa-collection__item">
                                                <a href="{$context?context-path}/historicaldocuments/{$vol/@xml:id}">
                                                    {(: v2 volume roots xinclude their titleStmt from the shared
                                                       *_includes.xml, so a direct child lookup is empty --
                                                       hsg:volume-title follows the include. :)
                                                     hsg:volume-title($vol)}
                                                </a>
                                            </li>
                                    }
                                </ul>
                            </div>
                        else (),
                        if (exists($children)) then
                            tags:drill-down-html($children, "Resources covering specific subjects within " || $entry/tei:catDesc/tei:term/string(), $context)
                        else ()
                    )
                else if (exists($children[?count gt 0])) then
                    (: Production's sentence, with its counts computed live:
                       the resources tagged beneath this entry and the
                       distinct tags they carry (hsg-shell tags:show-tag). :)
                    (: The ids are bound first and looked up in a map: as a
                       predicate path, $entry//tei:category/@xml:id was
                       evaluated again for each of the ~21,000 terms, three of
                       the four seconds /tags/people took (OP#1629). :)
                    let $ids := map:merge($entry//tei:category/@xml:id ! map:entry(string(.), true()))
                    let $below := $terms[map:contains($ids, string(.))]
                    return (
                        <p>No resources have been specifically identified as &#x201C;{$entry/tei:catDesc/tei:term/string()},&#x201D;
                        but {count($below/root(.)/tei:TEI)} resources beneath this level in the taxonomy have been tagged
                        with {count(distinct-values($below))} distinct tags. Please dig deeper:</p>,
                        tags:drill-down-html($children, (), $context)
                    )
                else
                    <p>No resources have been tagged {$entry/tei:catDesc/tei:term/string()}.</p>
            }
        </div>
};

(:~
 : The count after each name is a gray pill of its own class, not
 : usa-tag (a status label: uppercase, dark fill, no gap). Screen readers
 : hear ", N resources" rather than a digit run into the name. A zero
 : still shows as "0", as before.
 :)
declare %private function tags:drill-down-html($children as map(*)*, $heading as xs:string?, $context as map(*)) as element(div) {
    <div class="tags-drilldown">
        { if (exists($heading)) then <h2>{$heading}</h2> else () }
        <ul class="usa-sidenav">
            {
                for $child in $children
                return
                    <li class="usa-sidenav__item">
                        <a href="{$context?context-path}/tags/{$child?entry/@xml:id}">
                            {$child?entry/tei:catDesc/tei:term/string()}
                            <span class="tags-drilldown__count"><span class="usa-sr-only">, </span>{$child?count}<span class="usa-sr-only">{if ($child?count = 1) then " resource" else " resources"}</span></span>
                        </a>
                    </li>
            }
        </ul>
    </div>
};
