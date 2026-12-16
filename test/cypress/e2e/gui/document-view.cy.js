// Document view (#1081): number + title heading with its source-note marker,
// dateline, ruler, and the footnote apparatus.
//
// The "document-view" ODD mode (resources/odd/hsg-jinks.odd, selected in
// templates/pages/volume/interior.html for frus-division-type='document')
// renders the division's own body: the heading, its opener and its prose all
// come from there. Nothing is synthesized from the teiHeader, which is page
// chrome (breadcrumb, title) -- doing so rendered each of them twice.
//
// Footnotes live in standOff/listAnnotation and point *at* the in-body anchors
// (note/@corresp = '#' || anchor/@xml:id), the reverse of what the base ODD
// expects, so hsg-jinks.odd overrides the anchor and note models.
//
// baseUrl is http://localhost:8080/exist/apps/hsg-jinks (cypress.config.cjs),
// i.e. the port as seen from inside the container. If the host port is remapped,
// run with:
// `cypress run --config baseUrl=http://localhost:<host-port>/exist/apps/hsg-jinks`.

const VOLUME = "historicaldocuments/frus1981-88v05";

const VOLUME_TITLE =
    "Foreign Relations of the United States, 1981–1988, Volume V, Soviet Union, March 1985–October 1986";

// Text of an element with the footnote marker stripped, whitespace collapsed.
const textWithoutMarker = ($el) => {
    const clone = $el.clone();
    clone.find("sup.footnote-ref").remove();
    return clone.text().replace(/\s+/g, " ").trim();
};

const DOCS = [
    {
        id: "d1",
        heading:
            "1. Letter From President Reagan to Soviet General Secretary Gorbachev",
        dateline: "Washington, March 11, 1985",
        // note @n, in document order; ids are division-qualified TEI-derived
        // ids ({file stem}-f{n}, e.g. #d1-f2) -- not the legacy
        // #fn:1.7.4.4.8.8.8.5 scheme, which was a node path into the old
        // monolithic volume file and is not derivable from split TEI.
        footnotes: ["d1-f1", "d1-f2"],
    },
    {
        id: "d3",
        heading:
            "3. Memorandum From John Lenczowski of the National Security Council Staff to the President’s Assistant for National Security Affairs (McFarlane)",
        dateline: "Washington, March 12, 1985",
        footnotes: ["d3-f1", "d3-f2", "d3-f3", "d3-f4", "d3-f5"],
    },
];

describe("document view", () => {
    DOCS.forEach(({ id, heading, dateline, footnotes }) => {
        // The tests of each document share one visit.
        describe(id, { testIsolation: false }, () => {
            before(() => cy.visit(`${VOLUME}/${id}`));

            it("renders the document's number and title as the page's h1", () => {
                cy.get("main h1")
                    .should("be.visible")
                    .then(($h1) => expect(textWithoutMarker($h1)).to.eq(heading));
            });

            it("renders exactly one h1", () => {
                cy.get("main h1").should("have.length", 1);
            });

            // The volume title belongs to the page chrome and appears once,
            // as the navigation title above the content. It used to be
            // rendered a second time as an overline inside the document; the
            // two strings are identical for all 694 volumes (titleStmt and
            // seriesStmt/title[@type='complete'] carry the same text), and the
            // reference site has no overline at all.
            it("carries the volume title once, above the document, for print", () => {
                cy.get("main .hsg-navigation-title")
                    .should("exist")
                    .invoke("text")
                    .then((t) => t.replace(/\s+/g, " ").trim())
                    .should("eq", VOLUME_TITLE);
                cy.get("main").contains(VOLUME_TITLE).should("have.length", 1);
                cy.get("main .overline").should("not.exist");
            });

            it("renders the place and date as a dateline", () => {
                // The opener's own tei:dateline, reference parity with
                // hsg-shell -- not the setting-derived .dateline block, which
                // only attachments use (they have no opener of their own).
                cy.get("main .tei-dateline")
                    .should("be.visible")
                    .invoke("text")
                    .then((t) => t.replace(/\s+/g, " ").trim())
                    .should("eq", dateline);
            });

            it("marks the heading with a reference to the source note", () => {
                // The source note has no in-body anchor -- it belongs to the
                // heading -- so its marker is rendered by the TEI model, not by
                // the anchor model.
                cy.get("main h1 sup.footnote-ref a")
                    .should("have.attr", "href", `#${footnotes[0]}`)
                    .and("have.attr", "id", `${footnotes[0]}ref`);
            });

            it("renders a ruler and one numbered footnote list", () => {
                cy.get("main hr").should("have.length", 1);
                cy.get("main ol.footnotes").should("have.length", 1);
                cy.get("main ol.footnotes > li").should(
                    "have.length",
                    footnotes.length,
                );
            });

            it("gives every footnote the id its marker points at", () => {
                footnotes.forEach((noteId, i) => {
                    cy.get("main ol.footnotes > li")
                        .eq(i)
                        .should("have.attr", "id", noteId)
                        .and("have.attr", "value", String(i + 1));
                });
            });

            it("links every in-body marker to a footnote that links back", () => {
                cy.get("main .tei-body sup.footnote-ref a").each(($a) => {
                    const href = $a.attr("href");
                    const refId = $a.attr("id");
                    expect(href).to.eq(`#${refId.replace(/ref$/, "")}`);
                    // the note exists and its backlink targets this marker
                    cy.get(`main ol.footnotes > li${href}`)
                        .find("a.footnote-backlink")
                        .should("have.attr", "href", `#${refId}`);
                });
            });
        });
    });

    describe("d96 (document with attachments)", { testIsolation: false }, () => {
        // The reference site renders attachments inline inside their parent and
        // 404s /d96-a1; the notes of all three parts share ONE consolidated list,
        // which is why the attachments' @n continue the parent's numbering.
        // The tests share one visit.
        before(() => cy.visit(`${VOLUME}/d96`));

        it("inlines both attachments under their encoded labels", () => {
            cy.get("main .attachment").should("have.length", 2);
            cy.get("main .attachment-label").then(($labels) => {
                const labels = [...$labels].map((el) =>
                    el.textContent.replace(/\s+/g, " ").trim(),
                );
                expect(labels).to.deep.eq(["Tab I", "Tab II"]);
            });
        });

        // Title and dateline come out of the attachment's own body, exactly
        // once each: the body already carries them (the head holds the source
        // note's anchor too), so the ODD renders the body rather than
        // synthesizing a second copy from the teiHeader.
        it("gives each attachment its own title and dateline, once", () => {
            cy.get("main .attachment").each(($att) => {
                cy.wrap($att)
                    .find(".tei-head")
                    .should("have.length", 1)
                    .invoke("text")
                    .then((t) => t.replace(/\s+/g, " ").trim())
                    .should("contain", "Paper Prepared by an Interagency Working Group");
                cy.wrap($att)
                    .find(".tei-dateline")
                    .should("have.length", 1)
                    .invoke("text")
                    .then((t) => t.replace(/\s+/g, " ").trim())
                    .should("eq", "Washington, undated");
            });
        });

        it("carries no duplicate element ids", () => {
            cy.get("main [id]").then(($els) => {
                const ids = [...$els].map((el) => el.id);
                const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
                expect(duplicates, "duplicate ids in main").to.deep.eq([]);
            });
        });

        it("consolidates parent and attachment footnotes into one list", () => {
            cy.get("main ol.footnotes").should("have.length", 1);
            cy.get("main ol.footnotes > li")
                .should("have.length", 11)
                .then(($lis) => {
                    // Each id is its anchor's xml:id (global:footnote-id): the
                    // parent's d96-f1 to d96-f5, then each attachment's, which
                    // start with the attachment's own id. frus-tei 2 writes
                    // them so (d96-a1-f1); earlier data repeated the parent's
                    // ids in each attachment, and the app qualifies those with
                    // the file (d96-a1-d96-f1).
                    const ids = [...$lis].map((li) => li.id);
                    expect(ids.slice(0, 5)).to.deep.eq(["d96-f1", "d96-f2", "d96-f3", "d96-f4", "d96-f5"]);
                    expect(ids.slice(5, 8).every((id) => id.startsWith("d96-a1-")), ids.slice(5, 8).join()).to.eq(true);
                    expect(ids.slice(8).every((id) => id.startsWith("d96-a2-")), ids.slice(8).join()).to.eq(true);
                    // numbering runs 1..11 across the parent and both attachments
                    const values = [...$lis].map((li) => li.getAttribute("value"));
                    expect(values).to.deep.eq(
                        Array.from({ length: 11 }, (_, i) => String(i + 1)),
                    );
                });
        });
    });

    describe("attachment URLs", () => {
        // Attachments are rendered inline in their parent and have no page of
        // their own, as on the reference site, which 404s these URLs. The data
        // disagrees -- each attachment carries a relatedItem type="canonical"
        // advertising this very URL -- but the reference site is authoritative.
        ["d96-a1", "d96-a2", "d125-a1"].forEach((id) => {
            it(`${id}: is not a page of its own`, () => {
                cy.request({
                    url: `${VOLUME}/${id}`,
                    failOnStatusCode: false,
                }).then((res) => {
                    expect(res.status).to.eq(404);
                    // still the styled error page, not a bare error
                    expect(res.headers["content-type"]).to.contain("text/html");
                });
            });
        });

        it("the parent document is unaffected", () => {
            cy.request(`${VOLUME}/d96`).its("status").should("eq", 200);
        });
    });

    describe("unknown division ids", () => {
        // id() tokenizes its argument on whitespace, so an id with a space in it
        // resolved to several elements (crashing root($doc) with a raw XPTY0004)
        // or to the division itself under a second URL.
        const MISSES = [
            ["comp1", "no such division"],
            ["d9999", "no such document"],
            ["D1", "ids are case-sensitive"],
            ["d1%20d3", "two ids in one segment must not resolve, nor crash"],
            ["d1%20", "a trailing space must not serve d1 under a second URL"],
            ["%20d1", "nor a leading one"],
        ];

        MISSES.forEach(([id, why]) => {
            it(`${id}: 404 (${why})`, () => {
                cy.request({
                    url: `${VOLUME}/${id}`,
                    failOnStatusCode: false,
                }).then((res) => {
                    expect(res.status).to.eq(404);
                    // a miss, not an internal error leaking through as a page
                    expect(res.body).not.to.contain("java:org.exist");
                });
            });
        });

        it("an unknown volume is a 404 too", () => {
            cy.request({
                url: "historicaldocuments/nosuchvolume/d1",
                failOnStatusCode: false,
            })
                .its("status")
                .should("eq", 404);
        });
    });

    describe("documents without footnotes", () => {
        // 8 of 341 documents have no standOff notes at all (7 editorial notes and
        // 1 historical document). They must not emit an empty list or a stray rule.
        ["d34", "d304"].forEach((id) => {
            it(`${id}: renders neither a ruler nor a footnote list`, () => {
                cy.visit(`${VOLUME}/${id}`);
                cy.get("main h1").should("be.visible");
                cy.get("main hr").should("not.exist");
                cy.get("main ol.footnotes").should("not.exist");
                cy.get("main h1 sup.footnote-ref").should("not.exist");
            });
        });

        it("d304: renders no dateline, since its setting is empty", () => {
            cy.visit(`${VOLUME}/d304`);
            cy.get("main .tei-dateline").should("not.exist");
            cy.get("main .dateline").should("not.exist");
        });
    });

    it("d299: renders a date-only dateline without a leading comma", () => {
        // 4 documents have a date but no placeName.
        cy.visit(`${VOLUME}/d299`);
        cy.get("main .tei-dateline")
            .invoke("text")
            .then((t) => t.replace(/\s+/g, " ").trim())
            .should("eq", "October 9, 1986");
    });
});
