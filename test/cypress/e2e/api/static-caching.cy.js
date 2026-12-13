// The app's static files keep their addresses across deploys, so browsers
// revalidate them on each use (max-age=0), and while a file is unchanged the
// answer is a 304 with no body (OP#1644). s-maxage lets a shared cache such
// as nginx keep them for 10 minutes. Only font files are cached for a year;
// the stylesheets beside them are not.

describe("caching of the app's static files", () => {
    [
        "resources/css/hsg-theme.css",
        "resources/scripts/search-timeline.js",
        "resources/i18n/app/en.json",
        "resources/images/body-bg.png",
        "resources/fonts/font.css",
    ].forEach((path) => {
        it(`${path}: revalidated on each use, and 304 while unchanged`, () => {
            cy.request(path).then((response) => {
                expect(response.headers["cache-control"]).to.eq("max-age=0, s-maxage=600");
                const lastModified = response.headers["last-modified"];
                expect(lastModified, "Last-Modified").to.be.a("string");
                cy.request({ url: path, headers: { "If-Modified-Since": lastModified } })
                    .its("status").should("eq", 304);
            });
        });
    });

    it("keeps a year for font files", () => {
        cy.request("resources/fonts/inter-v19-latin_latin-ext-500.woff2")
            .its("headers").its("cache-control").should("eq", "max-age=31536000");
    });
});
