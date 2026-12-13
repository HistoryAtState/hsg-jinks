// The Volumes filter lists the volumes the results come from (OP#1442): the
// ticked ones, then the first few others, and the rest under "N more
// volumes", a disclosure with the search page's plus and minus. Each label
// is the volume's short title, built from its title parts as hsg-shell
// built it, so the volume number is always in the same place.
describe("Volumes filter", () => {
    const shown = 5;
    const group = () => cy.contains(".hsg-filter-group legend", "Volumes").parent();

    it("lists at most five volumes, and the rest under N more volumes", () => {
        cy.visit("search?q=president&within=documents");
        group().within(() => {
            cy.root().children(".usa-checkbox").its("length").should("be.within", 1, shown);
            cy.get("details.hsg-volumes-more").then(($more) => {
                if (!$more.length) {
                    return;
                }
                cy.root().children(".usa-checkbox").should("have.length", shown);
                cy.wrap($more).should("not.have.attr", "open");
                cy.wrap($more).find(".usa-checkbox").its("length").then((count) => {
                    cy.wrap($more).find("summary")
                        .should("have.text", `${count} more ${count === 1 ? "volume" : "volumes"}`);
                });
                cy.wrap($more).find("summary").click();
                cy.wrap($more).should("have.attr", "open");
                cy.wrap($more).find(".usa-checkbox").first().should("be.visible");
            });
        });
    });

    it("shows a ticked volume, checked, outside the disclosure", () => {
        cy.visit("search?q=soviet&within=documents&volume-id=frus1981-88v05");
        group().children(".usa-checkbox").find("#volume-frus1981-88v05").should("be.checked");
    });

    it("labels a volume with its sub-series, volume number and title, in that order", () => {
        cy.visit("search?q=soviet&within=documents&volume-id=frus1981-88v05");
        cy.get("label[for='volume-frus1981-88v05'] .hsg-filter-group__label-text")
            .invoke("text").should("match", /^1981–1988, Vol\. V, Soviet Union/);
        cy.get("label[for='volume-frus1981-88v05']")
            .should("have.attr", "title").and("match", /^Foreign Relations of the United States, 1981–1988, Volume V/);
    });
});
