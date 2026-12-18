// pb-page's theme is components.css without its font rules: pb-components
// resolves a theme's relative URLs against the page, so Safari requested the
// fonts at addresses that don't exist.
describe("The theme of pb-page", () => {
    const styleRules = (css) => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(css);
        return [...sheet.cssRules].filter((rule) => !(rule instanceof CSSFontFaceRule)).map((rule) => rule.cssText);
    };

    it("is components.css without font rules and imports", () => {
        cy.request("resources/css/components.css").then(({ body: components }) => {
            cy.request("resources/css/pb-theme.css").then(({ status, headers, body: theme }) => {
                expect(status).to.eq(200);
                expect(headers["content-type"]).to.include("text/css");
                expect(/@font-face|@import/.test(theme), "font rules or imports").to.eq(false);
                const expected = styleRules(components);
                expect(expected.length).to.be.greaterThan(100);
                expect(styleRules(theme).join("\n") === expected.join("\n"), "same style rules").to.eq(true);
            });
        });
    });

    it("reaches the components", () => {
        cy.visit("about/faq");
        cy.get("pb-page").should("have.attr", "theme").and("match", /\/resources\/css\/pb-theme\.css$/);
        cy.get("pb-page").should(($page) => {
            // counts only: chai would print the whole stylesheet on a failure
            const rules = [...($page[0].stylesheet?.cssRules ?? [])];
            expect(rules.length, "theme rules").to.be.greaterThan(100);
            expect(rules.filter((rule) => rule.constructor.name === "CSSFontFaceRule").length, "font rules").to.eq(0);
        });
    });
});
