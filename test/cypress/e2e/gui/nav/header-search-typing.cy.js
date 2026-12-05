// Typing in the header's search box leaves the page where it is
// (OP#1628). The page used a scroll padding the height of the pinned
// header, which the browser keeps a text field's caret clear of; the
// header's own box sits inside it, so each keystroke scrolled the page up.
//
// Real keystrokes (CDP Input.insertText): Cypress's type() simulates
// events and scrolls the field into view itself, so it cannot show this.
// Chromium only.

const insertText = (text) => Cypress.automation("remote:debugger:protocol", {
    command: "Input.insertText",
    params: { text },
});

describe("typing in the header search box", () => {
    it("does not scroll the page", function () {
        if (Cypress.browser.family !== "chromium") {
            this.skip();
        }
        cy.viewport(1440, 900);
        cy.visit("historicaldocuments/frus1981-88v05/persons");
        cy.get("main h1").should("be.visible");
        cy.window().then((win) => win.scrollTo({ top: win.document.documentElement.scrollHeight, behavior: "instant" }));
        cy.window().its("scrollY").should("be.greaterThan", 2000).then((before) => {
            cy.get("#hsg-header-search").then(($input) => $input[0].focus({ preventScroll: true }));
            cy.then(() => insertText("s"));
            cy.then(() => insertText("a"));
            cy.get("#hsg-header-search").should("have.value", "sa");
            cy.wait(300);
            cy.window().its("scrollY").should("be.closeTo", before, 2);
        });
    });
});
