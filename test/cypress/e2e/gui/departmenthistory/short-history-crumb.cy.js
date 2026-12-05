// The Short History is filed under More Resources in the menu and sidebar
// (OP#1605), so its breadcrumb starts there too (OP#1635). Its address
// stays under /departmenthistory; Buildings keeps Department History.

// the layout renders the breadcrumb twice (desktop and mobile); read the first
const crumbs = () => cy.get('nav[aria-label="breadcrumb"] > ul').first().find("> li")
    .then(($li) => [...$li].map((li) => li.textContent.replace(/\s+/g, " ").trim()));

describe("Short History breadcrumb (OP#1635)", () => {
    it("starts a chapter's trail at More Resources", () => {
        cy.visit("departmenthistory/short-history/foundations");
        crumbs().then((labels) => {
            expect(labels.slice(0, 3)).to.deep.eq(["Home", "More Resources", "Short History"]);
        });
        cy.contains('nav[aria-label="breadcrumb"] a', "More Resources").should("have.attr", "href").and("match", /\/more-resources$/);
    });

    it("starts the contents page's trail at More Resources", () => {
        cy.visit("departmenthistory/short-history");
        crumbs().should("deep.eq", ["Home", "More Resources", "Short History"]);
    });

    it("leaves Buildings under Department History", () => {
        cy.visit("departmenthistory/buildings");
        crumbs().then((labels) => expect(labels[1]).to.eq("Department History"));
    });
});
