// Page routes send Last-Modified and answer a conditional request that is not
// older with 304 Not Modified (OP#1471, modules/last-modified.xqm).
describe("Last-Modified and 304 Not Modified", () => {
    const root = Cypress.config("baseUrl").replace(/\/$/, "");

    // one page per subsection, and one per kind of source in $lm:RULES
    // (modules/last-modified.xqm): a package, a file, a collection, the
    // POCOM people records, the hsgapi:view split into volume and
    // administration, a feed and the OPDS ebook catalog
    const PAGES = [
        "/historicaldocuments/nixon-ford",
        "/historicaldocuments/frus-history/research/emancipation",
        "/conferences/2006-china-cold-war",
        "/departmenthistory/people/by-name",
        "/education/modules/documents-intro",
        "/milestones/1961-1968",
        "/open/frus-latest.xml",
        "/api/v1/catalog",
        "/api/v1/catalog/all",
        "/api/v1/catalog/browse?tag=russia",
        "/tags/russia",
        "/",
        "/historicaldocuments",
        "/historicaldocuments/about-frus",
        "/historicaldocuments/frus1981-88v05",
        "/historicaldocuments/frus1981-88v05/d57",
        "/historicaldocuments/frus-history",
        "/historicaldocuments/pre-1861/serial-set",
        "/about",
        "/about/faq",
        "/conferences",
        "/countries",
        "/countries/argentina",
        "/countries/archives/argentina",
        "/departmenthistory",
        "/departmenthistory/people/secretaries",
        "/departmenthistory/travels/president",
        "/departmenthistory/visits",
        "/developer",
        "/education",
        "/milestones",
        "/open",
        "/search?q=soviet",
        "/search/tips",
        "/tags",
    ];

    const get = (url, headers = {}) =>
        cy.request({ url: `${root}${url}`, headers, followRedirect: false, failOnStatusCode: false });

    PAGES.forEach((url) => {
        it(`${url} answers 304 when not modified since its Last-Modified`, () => {
            get(url).then((first) => {
                expect(first.status).to.eq(200);
                const lastModified = first.headers["last-modified"];
                expect(lastModified, "Last-Modified").to.match(/^\w{3}, \d{2} \w{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/);

                get(url, { "If-Modified-Since": lastModified }).then((conditional) => {
                    expect(conditional.status).to.eq(304);
                    expect(conditional.body).to.be.empty;
                    expect(conditional.headers["last-modified"]).to.eq(lastModified);
                });

                const older = new Date(Date.parse(lastModified) - 86400000).toUTCString();
                get(url, { "If-Modified-Since": older }).then((stale) => {
                    expect(stale.status).to.eq(200);
                    expect(stale.headers["last-modified"]).to.eq(lastModified);
                });
            });
        });
    });

    // The editorial date ($lm:EDITORIAL_DATE_TIME) is the earliest
    // Last-Modified of every page: newer package dates still win.
    it("never dates a page before the editorial date", () => {
        get("/about").then((response) => {
            expect(Date.parse(response.headers["last-modified"]))
                .to.be.at.least(Date.parse("2026-12-01T12:00:00Z"));
        });
    });

    it("ignores an unparseable If-Modified-Since", () => {
        get("/about", { "If-Modified-Since": "yesterday" }).then((response) => {
            expect(response.status).to.eq(200);
        });
    });

    it("sends no Last-Modified with a 404 page", () => {
        get("/asdfg", { "If-Modified-Since": new Date().toUTCString() }).then((response) => {
            expect(response.status).to.eq(404);
            expect(response.headers).not.to.have.property("last-modified");
        });
    });

    // A page route without a rule falls back to the latest date of every
    // package, so a new page would not go stale, but would lose its own date.
    it("has a rule for every page route", () => {
        cy.readFile("modules/last-modified.xqm").then((source) => {
            const pageApis = source
                .match(/\$lm:PAGE_APIS := \(([^)]*)\)/)[1]
                .match(/"[^"]+"/g)
                .map((name) => name.replace(/"/g, ""));
            const ruled = new Set(
                [...source.match(/declare variable \$lm:RULES := map \{[\s\S]*?\n\};/)[0]
                    .matchAll(/^\s*"([a-z]+:[a-z0-9-]+)":/gm)].map((m) => m[1])
            );
            cy.task("findFiles", { pattern: "modules/*-api.json" }).then((files) => {
                const missing = [];
                files.forEach((file) => {
                    cy.readFile(file).then((spec) => {
                        Object.values(spec.paths || {})
                            .flatMap((item) => Object.values(item))
                            .map((op) => op.operationId)
                            .filter((id) => id && pageApis.includes(id.split(":")[0]) && !/:not-found$/.test(id))
                            .filter((id) => !ruled.has(id))
                            .forEach((id) => missing.push(`${file} ${id}`));
                    });
                });
                cy.then(() => {
                    expect(ruled.size, "rules found").to.be.greaterThan(0);
                    expect(missing).to.deep.eq([]);
                });
            });
        });
    });

    it("leaves the services routes alone", () => {
        get("/services/volume-ids").then((response) => {
            expect(response.status).to.eq(200);
            expect(response.headers).not.to.have.property("last-modified");
        });
    });
});
