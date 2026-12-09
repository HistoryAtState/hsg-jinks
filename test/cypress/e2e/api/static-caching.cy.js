// The app's stylesheets, scripts and translations keep their addresses
// across deploys, so they are sent with Cache-Control: no-cache: a browser
// asks again on each use, and while a file is unchanged the answer is a
// 304 with no body (OP#1644). Fonts are cached for a year; other files,
// such as images, keep the server's defaults.

describe("caching of the app's static files", () => {
    [
        "resources/css/hsg-theme.css",
        "resources/scripts/search-timeline.js",
        "resources/i18n/app/en.json",
    ].forEach((path) => {
        it(`${path}: no-cache, and 304 while unchanged`, () => {
            cy.request(path).then((response) => {
                expect(response.headers["cache-control"]).to.eq("no-cache");
                const lastModified = response.headers["last-modified"];
                expect(lastModified, "Last-Modified").to.be.a("string");
                cy.request({ url: path, headers: { "If-Modified-Since": lastModified } })
                    .its("status").should("eq", 304);
            });
        });
    });

    it("keeps a year for fonts", () => {
        cy.request("resources/fonts/inter-v19-latin_latin-ext-500.woff2")
            .its("headers").its("cache-control").should("eq", "max-age=31536000");
    });

    it("leaves images alone", () => {
        cy.request("resources/images/body-bg.png").its("headers").should("not.have.property", "cache-control");
    });
});
