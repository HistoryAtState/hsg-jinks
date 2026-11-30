// The first screen's fonts are preloaded from base.html (OP#1522): without
// it, the page is drawn in a fallback font first and the menu shifts when
// Public Sans swaps in. A preload only helps if its URL is exactly the one
// an @font-face rule loads; otherwise the font is downloaded twice.

describe("font preload", () => {
    it("preloads fonts that the stylesheets use, each served as woff2", () => {
        cy.request("countries").then(({ body }) => {
            const doc = new DOMParser().parseFromString(body, "text/html");
            const links = [...doc.querySelectorAll('head link[rel="preload"][as="font"]')];
            expect(links.map((l) => l.getAttribute("href"))).to.have.length.at.least(2);
            links.forEach((link) => {
                expect(link.hasAttribute("crossorigin"), "crossorigin").to.eq(true);
                // Root-relative href: resolve it against the server, not baseUrl's path.
                const origin = new URL(Cypress.config("baseUrl")).origin;
                cy.request(origin + link.getAttribute("href")).then((res) => {
                    expect(res.status).to.eq(200);
                    expect(res.headers["content-type"]).to.contain("font/woff2");
                });
            });
        });

        cy.visit("countries");
        cy.document().its("fonts.status").should("eq", "loaded");
        cy.window().then((win) => {
            const fontUrls = win.performance.getEntriesByType("resource")
                .filter((e) => e.name.endsWith(".woff2"))
                .map((e) => new URL(e.name).pathname);
            const preloaded = [...win.document.querySelectorAll('head link[rel="preload"][as="font"]')]
                .map((l) => new URL(l.href).pathname);
            preloaded.forEach((path) => {
                expect(fontUrls.filter((u) => u === path), `${path} downloaded once`).to.have.length(1);
            });
            // Each preloaded font is in use by an @font-face rule.
            const used = [...win.document.fonts].filter((f) => f.status === "loaded").length;
            expect(used).to.be.at.least(preloaded.length);
        });
    });
});
