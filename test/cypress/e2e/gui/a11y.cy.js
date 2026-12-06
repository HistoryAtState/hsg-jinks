// Accessibility gate: axe-core checks representative pages against WCAG 2.2
// AA and fails on any violation. The pages cover each layout: the home page,
// a section page with its list on the left, a FRUS volume, document and
// register, Department History lists, a country index, a tag drill-down,
// search results and Search Tips. A violation is logged with its rule,
// impact and elements before the test fails.

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

const PAGES = [
    "",
    "about/contact-us",
    "historicaldocuments",
    "historicaldocuments/frus1981-88v05",
    "historicaldocuments/frus1981-88v05/d1",
    "historicaldocuments/frus1981-88v05/persons",
    "departmenthistory/people",
    "departmenthistory/people/by-name/a",
    "countries/archives/all",
    "tags/secretaries-of-state",
    "search?q=nixon",
    "search/tips",
];

const report = (violations) => {
    violations.forEach(({ id, impact, help, nodes }) => {
        Cypress.log({
            name: "a11y",
            message: `${impact} ${id}: ${help} (${nodes.length})`,
            consoleProps: () => ({ id, impact, help, targets: nodes.map((n) => n.target.join(" ")) }),
        });
        nodes.forEach((n) => cy.task("log", `${id} ${impact} ${n.target.join(" ")}`, { log: false }));
    });
};

describe("accessibility (WCAG 2.2 AA, axe-core)", () => {
    PAGES.forEach((path) => {
        it(`/${path} has no violations`, () => {
            cy.visit(path);
            cy.get("body").should("be.visible");
            cy.injectAxe();
            cy.checkA11y(null, { runOnly: { type: "tag", values: WCAG } }, report);
        });
    });
});
