// USWDS tables (OP#1531): the palette paints every usa-table header navy, so
// header text must be white to be readable; cells align to the top. Checked
// on the Status of the Series page (the reported one) and two other pages
// with usa-table, since the rule applies to every one of them.

describe("usa-table styling", () => {
    [
        "historicaldocuments/status-of-the-series",
        "departmenthistory/visits/1990",
        "search/tips",
    ].forEach((page) => {
        it(`${page}: white header text on the navy header, top-aligned cells`, () => {
            cy.request(page).its("status").should("eq", 200);
            cy.visit(page);
            cy.get("main table.usa-table thead th").first()
                .should("have.css", "color", "rgb(255, 255, 255)")
                .and("not.have.css", "background-color", "rgba(0, 0, 0, 0)");
            cy.get("main table.usa-table tbody td").first()
                .should("have.css", "vertical-align", "top");
        });
    });
});
