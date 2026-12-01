// The header search fields (desktop and mobile menu) say "Search…" (OP#1564),
// in the page and in the cached /menu fragment.

describe("header search placeholder", () => {
    const placeholders = (url) =>
        cy.request(url).then(({ body }) => {
            const doc = new DOMParser().parseFromString(body, "text/html");
            const inputs = [...doc.querySelectorAll('input[type="search"][name="q"]')];
            expect(inputs, "search fields").to.have.length.at.least(1);
            return inputs.map((input) => input.getAttribute("placeholder"));
        });

    ["countries", "menu"].forEach((path) => {
        it(`/${path}`, () => {
            placeholders(path).each((placeholder) => expect(placeholder).to.eq("Search…"));
        });
    });

    it("shows it in the rendered header", () => {
        cy.visit("countries");
        cy.get("#hsg-header-search").should("have.attr", "placeholder", "Search…");
    });
});
