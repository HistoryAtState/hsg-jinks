// Covers #1178 "Discover resources by subject tag" -- the full /tags
// section flow (landing > full taxonomy / drill-down > tag page > linked
// resource) and its acceptance criteria: URL preservation, 404 handling,
// /tags/all never captured as a tag id, taxonomy links, ptr cross-reference
// resolution, drill-down hit counts matching the target page, live-computed
// landing counts, and non-blank empty/dig-deeper states.
//
// Data-derived counts (taxonomy subjects, tagged volumes/bios) come from the
// "tags" external data package (HistoryAtState/tags, fetched like the other
// 7 external packages) plus whatever FRUS volumes/secretary bios happen to
// carry tei:keywords locally -- both grow over time, so assertions on those
// counts use a lower bound, not an exact match, per CLAUDE.md's guidance for
// data-derived content from these packages.
//
// baseUrl is http://localhost:8080/exist/apps/hsg-jinks (cypress.config.cjs).
// Override for a remapped host port, e.g.
// `cypress run --config baseUrl=http://localhost:8095/exist/apps/hsg-jinks`.

describe("tags section landing and full taxonomy", () => {
    it("landing page shows the reference site's narrative, with live-computed counts and links into the section", () => {
        cy.visit("tags");
        cy.get("main h1").should("have.text", "Tags");

        cy.get("main p").eq(0).invoke("text").then((text) => {
            expect(text).to.include("Subject Taxonomy of the History of U.S.");
            const match = text.match(/covers\s+(\d+)\s+subjects/);
            expect(parseInt(match[1], 10)).to.be.at.least(500);
        });
        cy.get("main p").eq(1).invoke("text").then((text) => {
            const match = text.match(/website:\s*(\d+)/);
            expect(parseInt(match[1], 10)).to.be.at.least(60);
        });
        cy.get("main a[href$='/tags/people']").should("exist");
        cy.get("main a[href$='/tags/places']").should("exist");
        cy.get("main a[href$='/tags/topics']").should("exist");
        cy.get("main a[href$='/departmenthistory/people/secretaries']").should("exist");
        cy.get("main a[href$='/historicaldocuments']").should("exist");

        cy.contains("main a", "the full").click();
        cy.location("pathname").should("match", /\/tags\/all$/);
    });

    it("/tags/all renders the whole taxonomy as one nested list, every entry linking to its own tag page", () => {
        cy.visit("tags/all");
        cy.get("main h1").should("have.text", "All Tags");
        // Data-derived count (the taxonomy package can grow) -- lower bound only.
        cy.get("main li").should("have.length.at.least", 500);
        cy.contains("main a", "Reagan, Ronald").should("have.attr", "href").and("match", /\/tags\/reagan-ronald$/);
    });

    it("/tags/all is served as the taxonomy listing, never captured as tag id \"all\"", () => {
        cy.request("tags/all").its("status").should("eq", 200);
        cy.visit("tags/all");
        // The literal /tags/all route, not tagapi:view's browse template --
        // confirmed by the page title, not just the URL, since a
        // mis-routed request would still show a 200 at this same path.
        cy.get("main h1").should("have.text", "All Tags");
    });
});

describe("tag browse page: direct hits, dig-deeper, and empty states", () => {
    it("a directly-tagged FRUS volume renders as a direct hit, linking into historicaldocuments", () => {
        cy.visit("tags/reagan-ronald");
        cy.get("main h1").should("contain.text", "Reagan, Ronald");
        cy.contains("main h2", "Foreign Relations").parent().within(() => {
            cy.get("a").should("have.length.at.least", 1);
        });
        // The full FRUS data tags more than a dozen volumes; pick v05, which every data set has.
        cy.get('main .usa-collection a[href$="/historicaldocuments/frus1981-88v05"]')
            .should("contain.text", "Foreign Relations of the United States")
            .click();
        cy.location("pathname").should("match", /\/historicaldocuments\/frus1981-88v05$/);
    });

    it("a directly-tagged Secretary of State biography renders as a direct hit, linking into departmenthistory", () => {
        cy.visit("tags/acheson-dean-gooderham");
        cy.get("main h1").should("contain.text", "Acheson, Dean Gooderham");
        cy.contains("main h2", "Secretaries of State").should("exist");
        cy.contains("main .usa-collection a", "Dean Gooderham Acheson").click();
        cy.location("pathname").should("match", /\/departmenthistory\/people\/acheson-dean-gooderham$/);
    });

    it("a category with no direct hits but tagged descendants shows the dig-deeper drill-down, hit counts matching the target pages", () => {
        cy.visit("tags/presidents");
        cy.get("main h1").should("contain.text", "Presidents");
        cy.contains("main p", "Please dig deeper");
        // Production's sentence, counts computed live (data-derived, so only
        // their presence is checked)
        cy.contains("main p", "Please dig deeper").invoke("text").should("match",
            /No resources have been specifically identified as \u201cPresidents,\u201d\s+but \d+ resources beneath this level in the taxonomy have been tagged\s+with \d+ distinct tags\./);
        // The drill-down's own count for reagan-ronald must equal the
        // number of resources actually listed on /tags/reagan-ronald
        // itself (#1178's own acceptance criterion).
        cy.contains(".tags-drilldown a", "Reagan, Ronald").find(".tags-drilldown__count").invoke("text").then((countText) => {
            const drilldownCount = parseInt(countText.replace(/\D/g, ""), 10);
            cy.visit("tags/reagan-ronald");
            cy.get("main .usa-collection__item").its("length").should("eq", drilldownCount);
        });
    });

    it("drill-down counts are gray pills set apart from the name, read as \", N resources\"", () => {
        cy.visit("tags/presidents");
        cy.get(".tags-drilldown .usa-tag").should("not.exist");
        cy.get(".tags-drilldown__count").should("have.length.at.least", 10);
        cy.contains(".tags-drilldown a", "Reagan, Ronald").find(".tags-drilldown__count").as("count");
        // A pill: the radius is at least half the height (99rem in the CSS).
        cy.get("@count").then(($c) => {
            expect(parseFloat($c.css("border-radius"))).to.be.at.least($c[0].getBoundingClientRect().height / 2);
        });
        cy.get("@count")
            .should("have.css", "background-color", "rgb(230, 230, 230)")
            .and("have.css", "color", "rgb(27, 27, 27)")
            .and("have.css", "text-transform", "none")
            .and("have.css", "font-variant-numeric", "tabular-nums")
            .and("have.css", "margin-left", "8px");
        cy.get("@count").invoke("css", "min-width").then((w) => expect(parseFloat(w)).to.be.at.least(28));
        // Visible text is the number alone; screen readers hear ", N resources".
        cy.get("@count").invoke("text").should("match", /^, \d+ resources?$/);
        cy.get("@count").find(".usa-sr-only").should("have.length", 2);
        // The visible digits sit after a gap, not glued to the name.
        cy.contains(".tags-drilldown a", "Reagan, Ronald").then(($a) => {
            const range = document.createRange();
            range.selectNodeContents($a[0].firstChild);
            const nameRight = range.getBoundingClientRect().right;
            const pillLeft = $a[0].querySelector(".tags-drilldown__count").getBoundingClientRect().left;
            expect(pillLeft - nameRight).to.be.at.least(6);
        });
    });

    it("sets drill-down names like page text, serif and near-black (OP#1622)", () => {
        cy.visit("tags/secretaries-of-state");
        cy.contains(".tags-drilldown a", "Acheson, Dean Gooderham").then(($a) => {
            expect($a.css("font-family")).to.match(/Merriweather/);
            expect($a.css("color")).to.eq("rgb(27, 27, 27)");
        });
        cy.contains(".tags-drilldown a", "Acheson, Dean Gooderham").find(".tags-drilldown__count")
            .should("have.css", "font-family").and("match", /Public Sans/);
    });

    it("lists the Secretaries in the taxonomy's chronological order, as hsg-shell (OP#1622)", () => {
        cy.visit("tags/secretaries-of-state");
        cy.get(".tags-drilldown a").then(($a) => [...$a].slice(0, 4).map((a) => a.firstChild.textContent.trim()))
            .should("deep.eq", ["Jefferson, Thomas (S)", "Randolph, Edmund Jennings", "Pickering, Timothy", "Marshall, John"]);
    });

    it("an entry with nothing tagged anywhere beneath it renders a non-blank empty state", () => {
        // washington-george, not lincoln-abraham: FRUS coverage starts in
        // 1861, so a Washington entry can never gain a tagged volume, while
        // Lincoln legitimately picked one up as soon as frus1861 joined the
        // deployed data (the spec was written against a two-volume sample).
        cy.visit("tags/washington-george");
        cy.get("main h1").should("contain.text", "Washington, George");
        cy.contains("main p", "No resources have been tagged");
    });

    it("a definition's ptr cross-reference resolves to a working link to the target tag page", () => {
        cy.visit("tags/military-intervention-presence-and-withdrawal");
        cy.contains("main a", "Warfare").click();
        cy.location("pathname").should("match", /\/tags\/warfare$/);
    });

    it("an unknown tag id returns 404 with the error page; a valid id returns 200", () => {
        cy.request({ url: "tags/not-a-real-tag-id", failOnStatusCode: false }).its("status").should("eq", 404);
        cy.request("tags/reagan-ronald").its("status").should("eq", 200);
    });
});

describe("volume-landing sidebar tags coupling", () => {
    it("lists only tags the taxonomy defines, each with a label", () => {
        // lgbtq-rights is commented out of the upstream taxonomy. Only
        // frus1981-88v41 carries it, and that volume is not in the curated
        // frus-tei set, so here the check finds nothing to filter out.
        cy.visit("historicaldocuments/frus1981-88v05");
        cy.get(".tags-panel a[href*='/tags/lgbtq-rights']").should("not.exist");
        cy.get(".tags-panel .usa-in-page-nav__list a").should("have.length.at.least", 1).each(($a) => {
            expect($a.text().trim()).not.to.equal("");
        });
    });

    it("a tagged FRUS volume's landing page links each of its own tags into the tags section", () => {
        cy.visit("historicaldocuments/frus1981-88v05");
        cy.get(".tags-panel").should("exist").within(() => {
            cy.contains("a", "Arms Control and Disarmament").should("have.attr", "href").and("match", /\/tags\/arms-control-and-disarmament$/);
        });
        cy.get(".tags-panel").contains("a", "Arms Control and Disarmament").click();
        cy.location("pathname").should("match", /\/tags\/arms-control-and-disarmament$/);
    });
});

// The Tags subsection list (OP#1608), above the More Resources section
// list: the landing page, People, Places, Topics and the full taxonomy; a
// tag page marks the top-level category it is filed under.
describe("Tags subsection list", () => {
    [
        ["tags", "Overview", "page"],
        ["tags/people", "People", "page"],
        ["tags/all", "Full Taxonomy", "page"],
        ["tags/presidents", "People", "true"],
    ].forEach(([page, current, kind]) => {
        it(`marks ${current} on ${page}`, () => {
            cy.visit(page);
            cy.get("aside.before > nav.hsg-subsection-nav + nav.hsg-section-nav").should("exist");
            cy.get("aside.before .hsg-subsection-nav .hsg-sidebar-panel__title").should("have.text", "Tags");
            cy.get("aside.before .hsg-subsection-nav a").then(($a) => {
                expect([...$a].map((a) => a.textContent.trim())).to.deep.eq(["Overview", "People", "Places", "Topics", "Full Taxonomy"]);
            });
            cy.get("aside.before .hsg-subsection-nav a[aria-current]").should("have.length", 1)
                .and("have.attr", "aria-current", kind)
                .and("have.text", current);
        });
    });
});
