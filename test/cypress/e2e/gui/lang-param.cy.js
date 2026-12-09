// A lang parameter names the page's language only when the site supports
// it (context.json "languages": English only). page:resolve-language
// checks it against that list, as it checks the lang cookie and the
// browser's Accept-Language; before, /?lang=de marked English pages as
// German, which screen readers then read with German pronunciation.

describe("lang parameter", () => {
    ["", "historicaldocuments", "search?q=cuba"].forEach((page) => {
        it(`leaves ${page || "the home page"} in English with ?lang=de`, () => {
            const url = page + (page.includes("?") ? "&" : "?") + "lang=de";
            cy.request(url).its("body").should("match", /<html[^>]*\slang="en"/);
            cy.visit(url);
            cy.get("html").should("have.attr", "lang", "en");
        });
    });

    it("keeps a supported language", () => {
        cy.request("?lang=en").its("body").should("match", /<html[^>]*\slang="en"/);
    });
});
