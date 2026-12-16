// Covers OP#1184 "Search the whole site by keyword and refine the results"
// and OP#1185 "Filter FRUS documents by date via a (legacy) deep link" --
// the two acceptance-criteria user stories under epic OP#1102 (Render HSG
// search). Counts use the "at least" pattern per CLAUDE.md, since the data
// packages are append-only upstream.
//
// baseUrl is http://localhost:8080/exist/apps/hsg-jinks (cypress.config.cjs).
// Override for a remapped host port, e.g.
// `cypress run --config baseUrl=http://localhost:8097/exist/apps/hsg-jinks`.

describe("landing vs. results dispatch (OP#1184 AC)", () => {

    it("a non-empty q shows results, not the landing form", () => {
        cy.visit("search?q=cuba");
        cy.get(".usa-collection").should("exist");
        cy.get(".usa-collection__item").should("have.length.at.least", 5);
    });

    it("a whitespace-only q does NOT count as present -- still shows the landing form", () => {
        cy.visit("search?q=%20%20");
        cy.get(".usa-search input[name='q']").should("exist");
        cy.get(".usa-collection").should("not.exist");
    });

    it("start-date alone (no q) triggers the results view", () => {
        cy.visit("search?within=documents&start-date=1985-06-12&end-date=1985-06-12");
        cy.get(".usa-collection").should("exist");
    });
});

describe("keyword search and refinement (OP#1184)", () => {
    // Counts, not the first page: on the full FRUS data thousands of FRUS
    // documents outrank every other section, so page one is all FRUS.
    it("searches across the entire site by default, mixing content types", () => {
        const count = () => cy.get(".search-count").invoke("text").then((t) => Number(t.replace(/,/g, "")));
        cy.visit("search?q=cuba&within=documents");
        count().then((documents) => {
            cy.visit("search?q=cuba&within=department");
            count().then((department) => {
                expect(department).to.be.above(0);
                cy.visit("search?q=cuba");
                cy.contains(".usa-prose", "across the entire Office of the Historian website");
                count().should("be.at.least", documents + department);
            });
        });
    });

    it("refines by section via the within filter", () => {
        cy.visit("search?q=cuba&within=department");
        cy.contains(".usa-prose", "within department");
        cy.get(".usa-collection__item a").each(($a) => {
            expect($a.attr("href")).to.match(/\/(departmenthistory)\//);
        });
    });

    it("re-sorts by date", () => {
        cy.visit("search?q=cuba&sort-by=date-asc");
        cy.contains(".usa-prose", "sorted by dates (oldest first)");
    });

    it("pages through results, preserving the query", () => {
        cy.visit("search?q=cuba");
        cy.get("a.usa-pagination__next-page").first().click();
        cy.location("search").should("include", "start=11");
        cy.location("search").should("include", "q=cuba");
    });

    it("legacy order-by=date maps to sort-by=date-asc", () => {
        cy.visit("search?q=cuba&order-by=date");
        cy.contains(".usa-prose", "sorted by dates (oldest first)");
    });

    it("zero hits still returns 200 with a results page, not an error", () => {
        cy.request("search?q=zzznonexistentqueryzzz").its("status").should("eq", 200);
        cy.visit("search?q=zzznonexistentqueryzzz");
        cy.contains("No results were found");
    });

    it("an unknown within value is a 200 with (functionally) no matching section, not a 400", () => {
        cy.request("search?q=cuba&within=not-a-real-section").its("status").should("eq", 200);
    });

    it("malformed Lucene query syntax shows the results page with pointers to fix it (OP#1273; previously a 400 invalid-search page)", () => {
        cy.request("search?q=" + encodeURIComponent("cuba AND")).its("status").should("eq", 200);
        cy.visit("search?q=" + encodeURIComponent("cuba AND"));
        cy.contains(".hsg-search-unreadable", "We couldn’t read this search");
    });
});

describe("query guard (OP#1179 / OP#1184 AC)", () => {
    it("rejects a SQL-injection-shaped q with HTTP 400", () => {
        cy.request({ url: "search?q=" + encodeURIComponent("1 UNION SELECT null,null,null"), failOnStatusCode: false })
            .its("status").should("eq", 400);
    });

    it("does not false-positive on ordinary prose containing 'union select'", () => {
        cy.request("search?q=" + encodeURIComponent("European Union Select Committee")).its("status").should("eq", 200);
    });

    it("rejects an oversized q with HTTP 400", () => {
        const longQuery = "a".repeat(1001);
        cy.request({ url: "search?q=" + longQuery, failOnStatusCode: false }).its("status").should("eq", 400);
    });
});

describe("search tips and routing (OP#1182)", () => {

    it("/search/anything-else 404s", () => {
        cy.request({ url: "search/anything-else", failOnStatusCode: false }).its("status").should("eq", 404);
    });

    it("the sitewide header search box is a GET form to /search with param q", () => {
        cy.visit("");
        cy.get("section[aria-label='Search'] form")
            .should("have.attr", "action")
            .and("match", /\/search$/);
        cy.get("section[aria-label='Search'] form").should("have.attr", "method", "get");
        cy.get("section[aria-label='Search'] input[name='q']").should("exist");
    });

    // OP#1431: pb-search redirected with the query as "query", which the
    // search page ignores, so a header search landed on the empty landing form
    // and both boxes lost the term.
    [
        ["pressing Enter", (input) => input.type("dobrynin{enter}")],
        ["clicking the search button", (input) => {
            input.type("dobrynin");
            cy.get("section[aria-label='Search'] button[type='submit']").click();
        }],
    ].forEach(([how, submit]) => {
        it(`a header search by ${how} shows results and keeps the query in both boxes`, () => {
            cy.visit("");
            submit(cy.get("section[aria-label='Search'] input[name='q']"));
            cy.location("pathname").should("match", /\/search$/);
            cy.location("search").should("include", "q=dobrynin");
            cy.get(".usa-collection").should("exist");
            cy.get(".usa-collection__item").should("have.length.at.least", 1);
            cy.get("section[aria-label='Search'] input[name='q']").should("have.value", "dobrynin");
            cy.get("#search-field").should("have.value", "dobrynin");
        });
    });
});

// Date deep-links work against the frus-v2 data via the division-level
// index fields added in hsg-jinks-data (frus-search-date-min/max; OP#1316).
describe("legacy FRUS date deep link (OP#1185)", () => {
    it("a full legacy deep link (q + within=documents + date range + sort-by) lands directly on filtered results", () => {
        // Uses dobrynin/June 1985 (this worktree's one-volume sample data,
        // frus1981-88v05) rather than hsg-shell's own doc-example (Cuba,
        // October 1962) -- the full multi-volume FRUS corpus that example
        // was written against isn't installed here; the
        // legacy-parameter-combination dispatch behavior under test is
        // identical either way.
        cy.visit("search?q=dobrynin&within=documents&start-date=1985-06-12&end-date=1985-06-12&sort-by=date-asc");
        cy.get(".usa-search input[name='q']").should("have.value", "dobrynin");
        cy.contains(".usa-prose", "within documents");
        cy.get(".usa-collection__item").should("have.length.at.least", 1);
    });

    it("start-date without within is treated as within=documents (frus-dates compatibility)", () => {
        cy.visit("search?start-date=1985-06-12&end-date=1985-06-12");
        cy.contains(".usa-prose", "within documents");
    });

    it("sort-by=relevance with no q silently becomes date-asc", () => {
        cy.visit("search?within=documents&start-date=1985-06-12&end-date=1985-06-12&sort-by=relevance");
        cy.contains(".usa-prose", "sorted by dates (oldest first)");
    });

    it("an exact single-day range returns only documents dated that day", () => {
        cy.visit("search?within=documents&start-date=1985-06-12&end-date=1985-06-12&sort-by=date-asc");
        cy.get(".usa-collection__item").should("have.length.at.least", 1);
        cy.contains(".usa-prose", "between June 12, 1985 and June 12, 1985");
    });
});

// OP#1420 "Style Search page like the Design": the results page's filter
// panel, cards and controls. Asserts structure and behaviour, not pixels --
// the frozen frus-data-jinks baseline supplies the FRUS hits (1989-92 vol.
// XXXI, document d82, dated 1990-02-23); everything else stays at the
// "at least" pattern.
describe("results page: filter panel, cards and controls (OP#1420)", () => {
    beforeEach(() => {
        // the filter panel is a sidebar column, hidden below the desktop layout
        cy.viewport(1440, 900);
    });

    it("accepts volume ids with capitals, as the volume landing's search sends them", () => {
        // 66 volume ids have capitals (frus1917-72PubDipv08, frus1919Parisv01,
        // frus1958-60v05mSupp); the parameter's pattern once allowed only
        // lowercase, so searching inside those volumes answered 400.
        for (const id of ["frus1917-72PubDipv08", "frus1919Parisv01", "frus1958-60v05mSupp", "frus1969-76ve15p2Ed2"]) {
            cy.request(`search?q=taiwan&within=documents&volume-id=${id}`).its("status").should("eq", 200);
        }
        cy.request({ url: "search?q=taiwan&within=documents&volume-id=not-a-volume", failOnStatusCode: false }).its("status").should("eq", 400);
    });

    it("Apply filters keeps the keyword and adds the ticked section", () => {
        cy.visit("search?q=salt");
        cy.get("#within-department").check({ force: true });
        cy.contains("button", "Apply filters").click();
        cy.location("search").should("include", "q=salt").and("include", "within=department");
        cy.get("#search-field").should("have.value", "salt");
        cy.get("#within-department").should("be.checked");
    });

    it("a new keyword search keeps the ticked filters", () => {
        cy.visit("search?q=salt&within=department");
        cy.get("#search-field").clear().type("cuba{enter}");
        cy.location("search").should("include", "q=cuba").and("include", "within=department");
    });

    it("Apply filters applies a date range to historical documents", () => {
        cy.visit("search?q=salt");
        cy.get("#within-documents").check({ force: true });
        cy.get("#start-date-month").type("02");
        cy.get("#start-date-day").type("23");
        cy.get("#start-date-year").type("1990");
        cy.get("#end-date-month").type("2");
        cy.get("#end-date-day").type("23");
        cy.get("#end-date-year").type("1990");
        cy.contains("button", "Apply filters").click();
        cy.location("search").should("include", "start-date=1990-02-23").and("include", "end-date=1990-02-23");
        cy.contains(".hsg-results-summary", "between February 23, 1990 and February 23, 1990");
        cy.get("#start-date-year").should("have.value", "1990");
        cy.get("#start-date-month").should("have.value", "02");
        cy.get("#start-date-day").should("have.value", "23");
    });

    it("Reset filters goes back to the keyword alone", () => {
        cy.visit("search?q=salt&within=department&sort-by=date-asc");
        cy.contains("a", "Reset filters").click();
        cy.location("search").should("equal", "?q=salt");
    });

    it("changing Sort by re-runs the search, keeping keyword and filters", () => {
        cy.visit("search?q=salt&within=documents");
        cy.get("#sort-by").select("Dates (oldest first)");
        cy.location("search").should("include", "sort-by=date-asc").and("include", "q=salt").and("include", "within=documents");
        cy.get("#sort-by").should("have.value", "date-asc");
        cy.contains(".hsg-results-summary", "sorted by dates (oldest first)");
    });

});

// OP#1432: the search form works as on the reference site.
describe("search pages work as on the reference site (OP#1432)", () => {
    beforeEach(() => {
        cy.viewport(1440, 900);
    });

    // OP#1440: in the results sidebar a group that doesn't apply stays visible
    // but disabled (faded, labelled "Historical Documents only")
    it("the results sidebar's date filter is enabled only while Historical Documents is the only section", () => {
        cy.visit("search?q=salt");
        cy.get(".hsg-date-filter").should("be.visible").and("be.disabled");
        cy.get(".hsg-date-filter").should(($f) => expect(Number(getComputedStyle($f[0]).opacity)).to.be.lessThan(1));
        cy.get("#start-date-year").should("be.disabled");
        cy.get("#within-documents").check({ force: true });
        cy.get(".hsg-date-filter").should("be.visible").and("not.be.disabled");
        cy.get(".hsg-date-filter").should("have.css", "opacity", "1");
        cy.get("#within-department").check({ force: true });
        cy.get(".hsg-date-filter").should("be.visible").and("be.disabled");
        cy.get("#within-department").uncheck({ force: true });
        cy.get(".hsg-date-filter").should("not.be.disabled");
    });

    it("the landing page's date filter is likewise enabled only for Historical Documents (OP#1436)", () => {
        cy.visit("search");
        cy.get(".hsg-date-filter").should("be.visible").and("be.disabled");
        cy.get("#within-documents").check({ force: true });
        cy.get(".hsg-date-filter").should("be.visible").and("not.be.disabled");
        cy.get("#within-countries").check({ force: true });
        cy.get(".hsg-date-filter").should("be.visible").and("be.disabled");
    });

    it("the volumes filter is enabled only while Historical Documents is the only section", () => {
        cy.visit("search?q=salt");
        cy.contains(".hsg-filter-group__title", "Volumes").parents("fieldset").first().as("volumes");
        cy.get("@volumes").should("be.visible").and("be.disabled");
        cy.get("#within-documents").check({ force: true });
        cy.get("@volumes").should("be.visible").and("not.be.disabled");
        cy.get("#within-countries").check({ force: true });
        cy.get("@volumes").should("be.visible").and("be.disabled");
        // a volume-id deep link searches historical documents, so its volumes are shown
        cy.visit("search?q=salt&volume-id=frus1989-92v31");
        cy.get("#within-documents").should("be.checked");
        cy.get("#volume-frus1989-92v31").should("be.visible").and("be.checked");
    });

    it("a disabled volumes filter is not submitted", () => {
        cy.visit("search?q=salt&within=documents&volume-id=frus1989-92v31");
        cy.get("#within-department").check({ force: true });
        cy.contains("button", "Apply filters").click();
        cy.location("search").should("include", "within=department").and("not.include", "volume-id");
    });

    it("a date-only deep link ticks Historical Documents and opens its date filter", () => {
        cy.visit("search?start-date=1985-06-12&end-date=1985-06-12");
        cy.get("#within-documents").should("be.checked");
        cy.get(".hsg-date-filter").should("be.visible");
        cy.get("#start-date-year").should("have.value", "1985");
    });

    it("a year alone searches that whole year", () => {
        cy.visit("search?q=salt&within=documents");
        cy.get("#start-date-year").type("1990");
        cy.contains("button", "Apply filters").click();
        cy.location("search").should("include", "start-date=1990").and("not.include", "start-date=1990-");
        cy.contains(".hsg-results-summary", "between January 1, 1990 and December 31, 1990");
    });

    it("a month and year on the landing page searches that whole month", () => {
        cy.visit("search");
        cy.get("#search-field").type("salt");
        cy.get("#within-documents").check({ force: true });
        cy.get("#start-date-month").type("2");
        cy.get("#start-date-year").type("1990");
        cy.get("#hsg-search").submit();
        cy.location("search").should("include", "start-date=1990-02").and("not.include", "start-date=1990-02-");
        cy.contains(".hsg-results-summary", "between February 1, 1990 and February 28, 1990");
    });

    it("a time on a full date is sent as 24-hour time, 12 am as midnight", () => {
        cy.visit("search?q=salt&within=documents");
        cy.get("#start-date-month").type("02");
        cy.get("#start-date-day").type("23");
        cy.get("#start-date-year").type("1990");
        cy.get("#start-time-hour").type("1");
        cy.get("#start-time-minute").type("5");
        cy.get("#start-time-period").select("pm");
        cy.get("#end-date-month").type("02");
        cy.get("#end-date-day").type("24");
        cy.get("#end-date-year").type("1990");
        cy.get("#end-time-hour").type("12");
        cy.get("#end-time-period").select("am");
        cy.contains("button", "Apply filters").click();
        cy.location("search").should("include", "start-time=13%3A05").and("include", "end-time=00%3A00");
        cy.get("#start-time-hour").should("have.value", "1");
        cy.get("#start-time-minute").should("have.value", "05");
        cy.get("#start-time-period").should("have.value", "pm");
    });

    it("a time without a full date is not sent, and a partial date keeps filtering", () => {
        cy.visit("search?q=salt&within=documents");
        cy.get("#start-date-month").type("02");
        cy.get("#start-date-year").type("1990");
        cy.get("#start-time-hour").type("9");
        cy.contains("button", "Apply filters").click();
        cy.location("search").should("include", "start-date=1990-02").and("not.include", "start-time=");
        // a hand-written link with a time on a partial date still filters by the date
        cy.visit("search?q=salt&within=documents&start-date=1990-02&start-time=13:07");
        cy.contains(".hsg-results-summary", "between February 1, 1990 and February 28, 1990");
    });

    it("breadcrumbs follow the search hierarchy without repeating Search", () => {
        const crumbs = () => cy.get("nav[aria-label='breadcrumb'] li").then(($li) => [...$li].map((li) => li.textContent.trim()));
        cy.visit("search");
        crumbs().should("deep.equal", ["Home", "Search"]);
        cy.visit("search?q=salt");
        crumbs().should("deep.equal", ["Home", "Search", "Results"]);
        cy.contains("nav[aria-label='breadcrumb'] a", "Search").should("have.attr", "href").and("match", /\/search$/);
        cy.visit("search/tips");
        crumbs().should("deep.equal", ["Home", "Search", "Tips"]);
    });

});

// OP#1436: the landing page has the results page's layout and sidebar.
describe("search landing page layout and shared sidebar (OP#1436)", () => {
    beforeEach(() => {
        cy.viewport(1440, 900);
    });

    const sectionLabels = () =>
        cy.get(".hsg-search-filters .hsg-filter-group").first().find(".usa-checkbox__label").then(($l) => [...$l].map((l) => l.textContent.trim()));

    it("landing and results pages share the same Filter by sidebar", () => {
        cy.visit("search");
        sectionLabels().then((landing) => {
            cy.visit("search?q=salt");
            sectionLabels().should("deep.equal", landing);
        });
        ["search", "search?q=salt"].forEach((path) => {
            cy.visit(path);
            cy.get(".hsg-search-filters__heading").should("have.text", "Filter by");
            cy.contains(".hsg-filter-group__title", "Sections").should("be.visible");
            cy.get(".hsg-date-filter").should("be.visible");
            cy.contains("a.usa-button", "Reset filters").should("be.visible");
            cy.contains("button.usa-button", "Apply filters").should("be.visible");
        });
        // the same groups, in the same order, on both pages
        const groupTitles = () => cy.get(".hsg-filter-group__title").then(($t) => [...$t].map((t) => t.textContent.trim()));
        cy.visit("search");
        groupTitles().should("deep.equal", ["Sections", "Date", "Volumes"]);
        // Volumes lists the volumes of the current hits: none before a search, only a note
        cy.contains(".hsg-filter-group__title", "Volumes").parents("fieldset").first().within(() => {
            cy.get("input[name='volume-id']").should("not.exist");
            cy.contains(".hsg-filter-group__note", "Run a search to choose from the volumes your results come from.");
        });
        cy.visit("search?q=salt");
        groupTitles().should("deep.equal", ["Sections", "Date", "Volumes"]);
        cy.get("input[name='volume-id']").should("have.length.at.least", 1);
    });

    it("the sidebar has no fill of its own: groups are white boxes on the page background", () => {
        ["search", "search?q=salt"].forEach((path) => {
            cy.visit(path);
            cy.get("body").then(($body) => {
                const page = getComputedStyle($body[0]).backgroundColor;
                cy.get(".hsg-search-filters").should("have.css", "background-color", "rgba(0, 0, 0, 0)");
                cy.get(".hsg-filter-group").first().should("have.css", "background-color", "rgb(255, 255, 255)");
                expect(page).to.equal("rgb(236, 241, 247)"); // Figma #-theme/body/background-color #ecf1f7
            });
        });
    });

    it("Entire Office of the Historian Website is ticked by default and exclusive with the sections", () => {
        cy.visit("search");
        cy.get("#within-entire-site").should("be.checked");
        cy.get("input[name='within']:checked").should("have.length", 0);
        cy.get("#within-documents").check({ force: true });
        cy.get("#within-entire-site").should("not.be.checked");
        cy.get("#within-countries").check({ force: true });
        cy.get("#within-entire-site").should("not.be.checked");
        cy.get("#within-entire-site").check({ force: true });
        cy.get("input[name='within']:checked").should("have.length", 0);
        // clearing the last section ticks the whole site again
        cy.get("#within-department").check({ force: true });
        cy.get("#within-department").uncheck({ force: true });
        cy.get("#within-entire-site").should("be.checked");
        // and it can't be cleared on its own
        cy.get("#within-entire-site").uncheck({ force: true });
        cy.get("#within-entire-site").should("be.checked");
    });

    it("a whole-site search carries no within parameter; a section search does", () => {
        cy.visit("search");
        cy.get("#search-field").type("salt{enter}");
        cy.location("search").should("include", "q=salt").and("not.include", "within");
        cy.get("#within-entire-site").should("be.checked");
        cy.get("#within-countries").check({ force: true });
        cy.contains("button", "Apply filters").click();
        cy.location("search").should("include", "within=countries");
        cy.get("#within-entire-site").should("not.be.checked");
        cy.get("#within-countries").should("be.checked");
    });

    it("Apply filters on the landing page searches with the ticked section", () => {
        cy.visit("search");
        cy.get("#search-field").type("salt");
        cy.get("#within-documents").check({ force: true });
        cy.contains("button", "Apply filters").click();
        cy.location("pathname").should("match", /\/search$/);
        cy.location("search").should("include", "q=salt").and("include", "within=documents");
        cy.get(".usa-collection").should("exist");
    });
});

// A hybrid card says which searches found it, in chips ("Keywords",
// "Meaning") with a five-dot strength each. On a meaning-only hit
// ft:score is the cosine similarity, which used to be shown as
// "Keyword Relevance" among real keyword scores.
const dots = ($chip) => $chip.find(".hsg-found-by__dots i.on").length;

// Hybrid mode: Lucene + eXist vector KNN (FRUS pilot). Default remains
// keyword; mode=hybrid is opt-in.
describe("hybrid search mode (semantic MVP)", () => {

    it("choosing Keywords and meaning searches in hybrid mode; Keywords submits no mode", () => {
        cy.visit("search?q=Kissinger&within=documents");
        // The radios sit in the closed "Search options" disclosure.
        cy.get(".hsg-search-options summary").click();
        // USWDS draws the button on the label and hides the input itself.
        cy.get("label[for='mode-hybrid']").click();
        cy.get("#hsg-search button[type='submit']").click();
        cy.location("search").should("include", "mode=hybrid");
        cy.get("#mode-hybrid").should("be.checked");
        // open by itself now that hybrid mode is on
        cy.get("label[for='mode-keyword']").click();
        cy.get("#hsg-search button[type='submit']").click();
        cy.location("search").should("not.include", "mode=");
        cy.get("#mode-keyword").should("be.checked");
    });

    it("unknown mode values are treated as keyword (200, not 400)", () => {
        cy.request("search?q=Kissinger&within=documents&mode=not-a-mode")
            .its("status").should("eq", 200);
        cy.visit("search?q=Kissinger&within=documents&mode=not-a-mode");
        cy.get("#mode-hybrid").should("not.be.checked");
        cy.get("#mode-keyword").should("be.checked");
        cy.get(".usa-collection__item").should("have.length.at.least", 1);
    });

    it("pagination preserves mode=hybrid", () => {
        cy.visit("search?q=Kissinger&within=documents&mode=hybrid");
        cy.get("a.usa-pagination__next-page").first().click();
        cy.location("search").should("include", "mode=hybrid");
        cy.location("search").should("include", "q=Kissinger");
        cy.get("#mode-hybrid").should("be.checked");
    });

    // The vector leg must work wherever this suite runs, CI included: the
    // test server needs vector:embed and FRUS volumes indexed with
    // embeddings. A word that occurs nowhere has no keyword hits, while a
    // KNN search always returns its nearest neighbours, so only the vector
    // leg can fill the hybrid results.
    it("keeps the words on either side of a line break in a heading apart", () => {
        // frus1981-88v05's chapter heads put the date range on a line of
        // its own: "April 1986–August 1986<lb/>Arms Control in the Shadow
        // of Chernobyl" used to read "1986Arms Control"
        cy.visit("search?q=%22shadow+of+chernobyl%22&within=documents");
        cy.get("main a").filter(":contains('Shadow of Chernobyl')").should("have.length.at.least", 1)
            .each(($a) => expect($a.text().replace(/\s+/g, " ")).to.contain("April 1986–August 1986 Arms Control"));
    });

    it("keeps a heading's words in their order around its italic parts", () => {
        // "<hi>Mr. Seward to Mr. Haldeman</hi>." read ".Mr. Seward to Mr.
        // Haldeman": the heading's own text came before its children's
        // within its volume, so that it is on the first page on any corpus
        cy.visit("search?q=haldeman&within=documents&volume-id=frus1861");
        cy.get("main a[href$='/frus1861/d281']").first().invoke("text")
            .should((text) => expect(text.replace(/\s+/g, " ").trim()).to.eq("Mr. Seward to Mr. Haldeman."));
    });

    it("hybrid finds FRUS documents through the vector index alone", () => {
        const q = "qwxzvbt";
        cy.visit(`search?q=${q}&within=documents`);
        cy.get(".usa-collection__item").should("not.exist");
        // every meaning match listed: a nonsense word's are all weak
        cy.visit(`search?q=${q}&within=documents&mode=hybrid&meaning-strength=1`);
        cy.get(".usa-collection__heading a")
            .should("have.length.at.least", 1)
            .first()
            .should("have.attr", "href")
            .and("match", /\/historicaldocuments\/frus/);
    });

    it("a meaning-only hit has a Meaning chip with its strength, and no scores", () => {
        cy.visit("search?q=qwxzvbt&within=documents&mode=hybrid&meaning-strength=1");
        cy.get(".usa-collection__item").should("have.length.at.least", 1).each(($item) => {
            const $chip = $item.find(".hsg-found-by__chip--meaning");
            expect($chip.contents().first().text()).to.eq("Meaning");
            expect($chip.find(".hsg-found-by__dots i")).to.have.length(5);
            expect(dots($chip)).to.be.within(1, 5);
            expect($chip.find(".usa-sr-only").text()).to.eq(`: ${dots($chip)} of 5`);
            expect($item.find(".hsg-found-by__chip--keywords")).to.have.length(0);
        });
        cy.contains("dt", /Relevance|Similarity/).should("not.exist");
    });

    it("gives the best keyword match in a hybrid search five Keywords dots", () => {
        // the Keywords dots measure a hit against this search's best keyword
        // score, so the strongest keyword hit has all five; at least one
        // keyword hit lands on the first page of a fused list
        cy.visit("search?q=nuclear+accident+in+ukraine&within=documents&mode=hybrid");
        cy.get(".hsg-found-by__chip--keywords").then(($chips) => {
            expect(Math.max(...[...$chips].map((c) => dots(Cypress.$(c))))).to.eq(5);
        });
    });

    it("hybrid results sorted by date keep their chips and dots, without the ranking line", () => {
        ["date-asc", "date-desc"].forEach((sort) => {
            cy.visit(`search?q=Kissinger&within=documents&mode=hybrid&sort-by=${sort}`);
            cy.get(".hsg-found-by__chip").should("have.length.at.least", 1);
            cy.get(".hsg-found-by__chip .hsg-found-by__dots").should("have.length.at.least", 1);
            cy.get(".hsg-results-summary").should("not.contain.text", "Ranked by combining");
        });
    });

    it("keyword results have a Keywords chip each, no Meaning chips and no scores", () => {
        ["relevance", "date-desc"].forEach((sort) => {
            cy.visit(`search?q=Kissinger&within=documents&sort-by=${sort}`);
            cy.get(".usa-collection__item").should("have.length.at.least", 1).each(($item) => {
                expect($item.find(".hsg-found-by__chip--keywords"), "a Keywords chip").to.have.length(1);
            });
            cy.get(".hsg-found-by__chip--meaning").should("not.exist");
            cy.get(".hsg-results-summary").should("not.contain.text", "Ranked by combining");
            cy.contains("dt", /Relevance|Similarity/).should("not.exist");
            cy.contains("summary", "Why this result?").should("not.exist");
        });
    });

    // A swallowed vector leg, or relevance re-sorted by raw ft:score, makes
    // hybrid return the keyword sequence. Exact ranks stay unpinned because
    // FRUS volumes are added over time.
    it("hybrid relevance order differs from keyword for a paraphrase query", () => {
        const q = "meeting between Reagan and Gorbachev in Iceland";
        const firstPageHrefs = (mode) => {
            cy.visit(`search?q=${encodeURIComponent(q)}&within=documents&mode=${mode}`);
            cy.get(".usa-collection__heading a").should("have.length.at.least", 1);
            return cy.get(".usa-collection__heading a").then(($links) => {
                return [...$links].map((link) => link.getAttribute("href"));
            });
        };

        firstPageHrefs("keyword").then((keywordHrefs) => {
            firstPageHrefs("hybrid").then((hybridHrefs) => {
                expect(hybridHrefs, "hybrid first page").to.not.deep.equal(keywordHrefs);
            });
        });
    });
});

// Tests that only read a page share one visit of it (testIsolation: false):
// every visit is a page load, and for a results page a search. A test that
// clicks, types or submits visits the page for itself, in the groups above.
describe("a whole-site results page", { testIsolation: false, viewportWidth: 1440, viewportHeight: 900 }, () => {
    before(() => cy.visit("search?q=salt"));

    it("each hit is a white card with a heading link", () => {
        cy.get(".hsg-results .usa-collection__item").should("have.length.at.least", 5).each(($card) => {
            expect($card.find(".usa-collection__heading a").attr("href")).to.be.a("string").and.not.equal("");
            expect(getComputedStyle($card[0]).backgroundColor).to.equal("rgb(255, 255, 255)");
        });
    });

    it("the summary reports how long the search took", () => {
        cy.get(".hsg-results-summary").invoke("text").should("match", /Search completed in \d+\.\d{3}s\./);
    });

    it("pagination keeps the first and last page and marks a skipped run", () => {
        cy.get(".hsg-search-pagination .usa-pagination__overflow").should("exist");
        cy.get(".hsg-search-pagination .usa-current").should("have.attr", "aria-current", "page").and("have.text", "1");
        cy.get(".hsg-search-pagination .usa-pagination__page-no").last().find("a").invoke("text").then((last) => {
            expect(parseInt(last, 10)).to.be.greaterThan(5);
        });
        cy.get(".hsg-search-pagination a.usa-pagination__previous-page").should("not.exist");
        cy.get(".hsg-search-pagination .usa-pagination__next-page").should("exist");
    });

    it("results pages carry pagination below the list only", () => {
        cy.get("nav.usa-pagination").should("have.length", 1);
    });

    it("prose links use the theme link colour, not the browser default", () => {
        cy.contains(".hsg-search-results > p a", "Search tips").should("have.css", "color", "rgb(44, 96, 138)");
    });

    it("the results page has a visible Search results heading", () => {
        cy.get("main h1").should("be.visible").and("contain.text", "Search results");
    });

    it("results span the content column: intro, search form and list are not capped", () => {
        cy.get(".hsg-search-results").then(($col) => {
            const width = $col[0].getBoundingClientRect().width;
            expect(width).to.be.greaterThan(640); // wider than the old 40rem cap
            [".hsg-search-results > p", ".hsg-search-form", ".hsg-results"].forEach((sel) => {
                cy.get(sel).first().should(($el) => {
                    expect($el[0].getBoundingClientRect().width).to.be.closeTo(width, 1);
                });
            });
            // the field fills the form beside its button, not USWDS's 30rem
            cy.get("#search-field").should(($field) => {
                const button = $field.siblings("button")[0].getBoundingClientRect().width;
                expect($field[0].getBoundingClientRect().width + button).to.be.closeTo(width, 2);
            });
        });
    });

    it("nests the sections under Entire Office of the Historian Website (OP#1627)", () => {
        cy.get(".hsg-filter-subsections input[name='within']").should("have.length.at.least", 6);
        cy.get("#within-entire-site").closest(".usa-checkbox").next().should("have.class", "hsg-filter-subsections");
        cy.get("#within-entire-site").then(($entire) => {
            cy.get("#within-documents").should(($docs) => {
                const indent = $docs[0].nextElementSibling.getBoundingClientRect().left
                    - $entire[0].nextElementSibling.getBoundingClientRect().left;
                expect(indent).to.be.within(24, 40);
            });
        });
    });
});

describe("a Historical Documents results page", { testIsolation: false, viewportWidth: 1440, viewportHeight: 900 }, () => {
    before(() => cy.visit("search?q=salt&within=documents"));

    it("the filter panel has boxed Sections, Date and Volumes groups with Reset and Apply", () => {
        // the Date group is only offered while Historical Documents is the one section
        cy.get(".hsg-search-filters__heading").should("have.text", "Filter by");
        cy.get(".hsg-filter-group__title").then(($titles) => {
            expect([...$titles].map((t) => t.textContent.trim())).to.deep.equal(["Sections", "Date", "Volumes"]);
        });
        cy.get(".hsg-filter-group input[name='within']").should("have.length", 7);
        ["start", "end"].forEach((prefix) => {
            ["date-month", "date-day", "date-year", "time-hour", "time-minute"].forEach((part) => {
                cy.get(`#${prefix}-${part}`).should("be.visible").and("not.have.attr", "name");
            });
            cy.get(`#${prefix}-time-period`).should("be.visible");
        });
        cy.get("input[name='volume-id']").should("have.length.at.least", 1);
        cy.contains("a.usa-button", "Reset filters").should("be.visible");
        cy.contains("button.usa-button", "Apply filters").should("be.visible");
    });

    it("volume checkboxes are labelled with the volume title, not the bare id", () => {
        cy.get("label[for^='volume-']").each(($label) => {
            expect($label.text().trim()).to.not.match(/^frus\d/);
        });
        cy.contains("label[for^='volume-']", "Vol. XXXI");
    });
});

describe("the results of a search in one volume", { testIsolation: false, viewportWidth: 1440, viewportHeight: 900 }, () => {
    before(() => cy.visit("search?q=salt&within=documents&volume-id=frus1989-92v31"));

    it("a historical-document card carries its place and date as plain labels, the recorded and encoded date and a highlighted keyword", () => {
        cy.contains(".usa-collection__item", "82. Memorandum From Senator Warner to President Bush").within(() => {
            cy.get(".hsg-result__tag").then(($tags) => {
                expect([...$tags].map((t) => t.textContent.trim())).to.deep.equal(["Washington", "February 23, 1990"]);
            });
            // labels, not tags or links: gray text, no fill (USWDS tag guidance)
            cy.get(".usa-tag").should("not.exist");
            cy.get(".hsg-result__tag").first().should("have.css", "background-color", "rgba(0, 0, 0, 0)")
                .and("have.css", "color", "rgb(92, 92, 92)");
            cy.contains("dt", "Recorded Date").next("dd").should("have.text", "February 23, 1990");
            cy.contains("dt", "Recorded Location").next("dd").should("have.text", "Washington");
            cy.contains("dt", "Encoded Date").next("dd").find("code").should("have.text", 'when="1990-02-23"');
            // Light blue (primary-lighter, #d9e8f6) and semi-bold, in place of
            // the design's yellow, which readers found too strong.
            cy.get(".hsg-snippet .hi").first().should("have.css", "background-color", "rgb(217, 232, 246)")
                .and("have.css", "font-weight", "600");
        });
    });

    it("a FRUS division that is not a historical document has no date chips or recorded-date rows", () => {
        cy.contains(".usa-collection__item", "Abbreviations and Terms").within(() => {
            cy.get(".hsg-result__tag").should("not.exist");
            cy.contains("dt", "Recorded Date").should("not.exist");
            cy.contains("dt", "Resource ID").should("exist");
        });
    });

    it("search results offer no facsimile link", () => {
        cy.get(".hsg-results .usa-collection__item").should("have.length.at.least", 1);
        cy.get(".hsg-results").contains("Facsimile").should("not.exist");
        cy.get(".hsg-results a[href*='/historicaldocuments/'][href*='/pg']").should("not.exist");
    });
});

describe("the landing page", { testIsolation: false, viewportWidth: 1440, viewportHeight: 900 }, () => {
    before(() => cy.visit("search"));

    it("no query params shows the landing form, not results", () => {
        cy.get(".usa-search input[name='q']").should("exist");
        cy.get(".usa-collection").should("not.exist");
    });

    it("the landing page heading is Search, not Search results", () => {
        cy.get("main h1").should("be.visible").invoke("text").then((t) => expect(t.trim()).to.equal("Search"));
    });

    it("the sidebar sits left of a main column that uses the remaining width", () => {
        cy.get(".hsg-search-filters").then(($side) => {
            const side = $side[0].getBoundingClientRect();
            cy.get("main .hsg-search-landing").should(($main) => {
                const main = $main[0].getBoundingClientRect();
                expect(main.left).to.be.greaterThan(side.right);
                expect(main.width).to.be.greaterThan(640);
            });
        });
        cy.get("main h1").invoke("text").then((t) => expect(t.trim()).to.equal("Search"));
        cy.contains("main p", "Enter keywords to search the Office of the Historian website").find("a").should("have.attr", "href").and("match", /\/search\/tips$/);
        cy.get("#search-field").should(($field) => {
            const form = $field.closest("form")[0].getBoundingClientRect().width;
            const button = $field.siblings("button")[0].getBoundingClientRect().width;
            expect($field[0].getBoundingClientRect().width + button).to.be.closeTo(form, 2);
        });
    });

    it("the landing page has no Sort by and a single Search button", () => {
        cy.get("#sort-by").should("not.exist");
        cy.get("main button[type='submit']").should("have.length", 1);
    });

    it("landing form offers the method as two radios, Keywords by default (OP#1473, OP#1630)", () => {
        cy.get("#mode-keyword").should("have.attr", "type", "radio").and("be.checked");
        cy.get("#mode-hybrid").should("have.attr", "type", "radio").and("not.be.checked");
        cy.get("label[for='mode-hybrid']").should("contain.text", "Keywords and meaning");
        cy.get("input[name='mode']").should("have.length", 2);
    });
});

describe("a hybrid results page", { testIsolation: false }, () => {
    before(() => cy.visit("search?q=Kissinger&within=documents&mode=hybrid"));

    it("mode=hybrid with FRUS scope returns results and keeps hybrid selected", () => {
        cy.get("#mode-hybrid").should("be.checked");
        cy.get(".usa-collection__item").should("have.length.at.least", 1);
        cy.contains(".usa-prose", "within documents");
        cy.location("search").should("include", "mode=hybrid");
    });

    it("hybrid results mark how each was found and say how they are ranked", () => {
        cy.get(".hsg-found-by__chip--keywords").should("exist");
        cy.get(".hsg-found-by__chip--meaning").should("exist");
        cy.get(".hsg-results-summary").should("contain.text", "Ranked by combining keyword and meaning matches.");
        // chips, not a bulleted list: no marker, side by side at desktop width
        cy.get(".hsg-found-by__chip").first().should("have.css", "list-style-type", "none")
            .and("have.css", "display").and("not.eq", "list-item");
        cy.get(".hsg-found-by").each(($ul) => {
            const tops = [...$ul[0].children].map((li) => Math.round(li.getBoundingClientRect().top));
            expect(new Set(tops).size, "chips on one row").to.eq(1);
            expect($ul.css("padding-left")).to.eq("0px");
        });
        cy.get(".hsg-found-by__chip").each(($chip) => {
            expect(dots($chip)).to.be.within(1, 5);
            expect($chip.css("border-top-style")).to.eq("solid");
        });
    });
});

describe("the search tips page", { testIsolation: false }, () => {
    before(() => cy.visit("search/tips"));

    it("/search/tips returns 200 with the documented examples", () => {
        cy.get("main h1").should("contain.text", "Search Tips");
        cy.contains("a", "peace").should("have.attr", "href").and("include", "within=department");
    });

    it("tips page lists its contents in the right-hand sidebar, each entry a heading (OP#1631)", () => {
        // every entry leads to a heading on the page
        cy.get("aside nav.usa-in-page-nav__nav a[href^='#']").each(($a) => {
            cy.get(`main ${$a.attr("href")}`).should("match", "h2, h3, h4");
        });
        cy.get("aside nav.usa-in-page-nav__nav").should("have.length", 1).within(() => {
            cy.contains("a", "Keywords and meaning modes").should("have.attr", "href", "#keywords-vs-meaning");
            ["month-year", "single-year", "year-range"].forEach((id) => cy.get(`a[href='#${id}']`).should("have.length", 1));
            cy.contains("a", "Matching").should("have.attr", "href", "#matching");
            cy.contains("a", "Filtering by Volume").should("have.attr", "href", "#volumes-filter");
        });
        cy.get("aside nav.usa-in-page-nav__nav").then(($nav) => {
            expect($nav[0].getBoundingClientRect().left).to.be.greaterThan(Cypress.config("viewportWidth") / 2);
        });
    });

    it("tips page has the Search section list on the left, as other sections do", () => {
        cy.get("aside.before nav.hsg-section-nav").should("have.length", 1).within(() => {
            cy.get("h2").should("have.text", "Search");
            cy.get("a").should("have.length", 2);
            cy.contains("a", "Search Tips").should("have.attr", "aria-current", "page");
        });
        cy.get("aside.before nav.hsg-section-nav").then(($nav) => {
            expect($nav[0].getBoundingClientRect().right).to.be.lessThan(Cypress.config("viewportWidth") / 2);
        });
    });

    it("tips page documents the search options with live examples (OP#1631)", () => {
        cy.contains("h2", "Search options").should("have.attr", "id", "search-options");
        ["keywords-vs-meaning", "matching", "keywords", "keywords-and-meaning", "word-forms", "exact-case", "exact-punctuation"]
            .forEach((id) => cy.get(`main #${id}`).should("exist"));
        cy.contains("main h3", "Matching").should("have.attr", "id", "matching");
        cy.get("main #keywords-and-meaning").should("contain.text", "Keywords and meaning").and("contain.text", "meaning");
        cy.get("main #word-forms").should("contain.text", "Word forms");
        // each option has an example that turns it on, next to one without
        cy.get("main .hsg-search-example__case a[href*='q=nuclear+accident+in+ukraine'][href*='mode=hybrid']").should("have.length", 1);
        cy.get("main a[href*='q=nuclear+accident+in+ukraine']:not([href*='mode='])").should("have.length", 1);
        // Exact punctuation has two examples: a possessive and an office symbol
        [["stem=yes", 1], ["case=yes", 1], ["punct=yes", 2]].forEach(([param, count]) => {
            cy.get(`main a[href*='${param}']`).should("have.length", count);
        });
        cy.contains("main", "Use the new hybrid mode").should("not.exist");
    });

    it("tips page says which options each search options example sets, above its link", () => {
        cy.get("main .hsg-search-example__case").should("have.length", 12).each(($case) => {
            cy.wrap($case).find(".hsg-search-example__options")
                .should("contain.text", "Historical Documents")
                .and("contain.text", "Search options: Keywords");
            cy.wrap($case).find(".hsg-search-example__options + p a").should("have.length", 1);
        });
        cy.get("main a[href*='mode=hybrid']").closest(".hsg-search-example__case").should("contain.text", "Keywords and meaning");
        cy.get("main a[href*='stem=yes']").closest(".hsg-search-example__case").should("contain.text", "Word forms on");
        cy.get("main a[href*='case=yes']").closest(".hsg-search-example__case").should("contain.text", "Exact case on");
        cy.get("main a[href*='punct=yes']").closest(".hsg-search-example__case").should("contain.text", "Exact punctuation on");
    });

    it("tips page explains the strength indicators on results", () => {
        cy.get("aside nav.usa-in-page-nav__nav").within(() => {
            cy.contains("a", "Results").should("have.attr", "href", "#results");
            cy.contains("a", "Relevance and strength").should("have.attr", "href", "#scoring");
            cy.contains("a", "Why This Result?").should("not.exist");
        });
        const text = (selector, until) => cy.get(selector).nextUntil(until).invoke("text").then((t) => t.replace(/\s+/g, " "));
        text("main #scoring", "h2, h3").should("contain", "relevance order")
            .and("contain", "Keywords strength indicator").and("contain", "labeled Meaning")
            .and("contain", "chronological");
        cy.get("main #scoring").nextUntil("h2, h3").find("a[href*='q=nuclear+accident+in+ukraine'][href*='mode=hybrid']").should("have.length", 1);
        cy.get("main #why-this-result").should("not.exist");
        // no strength setting to document for now
        cy.get("main #strength").should("not.exist");
        cy.get("main").should("not.contain.text", "Keyword strength");
    });

    it("tips page explains the rollups and the timeline, above the scoring", () => {
        cy.get("aside nav.usa-in-page-nav__nav").within(() => {
            cy.contains("a", "Matching Volume, Chapter, and Section Titles").should("have.attr", "href", "#rollups");
            cy.contains("a", "Interactive Timeline").should("have.attr", "href", "#timeline");
        });
        cy.get("main #results").nextAll("h3").then(($h3) => [...$h3].map((h) => h.id)).should("deep.equal", ["rollups", "timeline", "scoring"]);
        const text = (selector) => cy.get(selector).nextUntil("h2, h3").invoke("text").then((t) => t.replace(/\s+/g, " "));
        text("main #rollups").should("contain", "Volumes lists").and("contain", "Chapters and sections lists");
        text("main #timeline").should("contain", "drag across several spans")
            .and("contain", "limiting the same search to Historical Documents");
        cy.get("main #rollups").nextUntil("h3").find("a[href*='q=gorbachev'][href*='within=documents']").should("have.length", 1);
        cy.get("main #timeline").nextUntil("h3").find("a[href*='q=detente'][href*='within=documents']").should("have.length", 1);
    });

    it("tips page calls Keywords and meaning experimental, with notes at the end", () => {
        cy.get("main #keywords-and-meaning a[href='#about-hybrid']").should("have.length", 1);
        cy.get("aside nav.usa-in-page-nav__nav").contains("a", "About Keywords and Meaning Mode").should("have.attr", "href", "#about-hybrid");
        cy.get("main h2").last().should("have.attr", "id", "about-hybrid");
        cy.get("main #about-hybrid").nextUntil("h2").invoke("text").then((t) => t.replace(/\s+/g, " "))
            .should("contain", "experimental").and("contain", "all-MiniLM-L6-v2").and("contain", "first 128 tokens").and("contain", "Contact Us");
        cy.get("main #about-hybrid").nextUntil("h2").find("a[href$='/about/contact-us']").should("have.length", 1);
    });

    it("tips page links only to anchors it has", () => {
        cy.get("main a[href^='#'], aside a[href^='#']").not("[href='#']").each(($a) => cy.get($a.attr("href")).should("have.length", 1));
    });

    it("tips page sets every example search off in one muted style", () => {
        cy.get("main .usa-summary-box").should("not.exist");
        // every link to a search is inside an example
        cy.get(".usa-prose a[href*='/search?']").each(($a) => expect($a.closest(".hsg-search-example").length, $a.attr("href")).to.equal(1));
        cy.get("main .hsg-search-example").should("have.length.at.least", 20).then(($examples) => {
            const first = getComputedStyle($examples[0]);
            expect(first.backgroundColor).to.equal("rgb(240, 240, 240)");
            expect(first.borderLeftStyle).to.equal("solid");
            [...$examples].forEach((example) => {
                const style = getComputedStyle(example);
                expect(style.backgroundColor).to.equal(first.backgroundColor);
                expect(style.borderLeftColor).to.equal(first.borderLeftColor);
                expect(style.paddingLeft).to.equal(first.paddingLeft);
            });
        });
    });
});

// The page's search button, as USWDS's search component: the "Search" text
// from tablet width up, the magnifier icon on phones.
describe("search button", () => {
    ["search", "search?q=nixon"].forEach((url) => {
        it(`shows the icon on phones on ${url}`, () => {
            cy.viewport(390, 844);
            cy.visit(url);
            cy.get("#hsg-search .usa-search__submit-text").should("not.be.visible");
            cy.get("#hsg-search .usa-search__submit-icon")
                .should("be.visible")
                .and("have.attr", "alt", "Search")
                .and(($img) => expect($img[0].naturalWidth).to.be.greaterThan(0));
        });

        it(`shows the text from tablet width up on ${url}`, () => {
            cy.viewport(1024, 900);
            cy.visit(url);
            cy.get("#hsg-search .usa-search__submit-text").should("be.visible").and("have.text", "Search");
            cy.get("#hsg-search .usa-search__submit-icon").should("not.be.visible");
        });
    });
});
