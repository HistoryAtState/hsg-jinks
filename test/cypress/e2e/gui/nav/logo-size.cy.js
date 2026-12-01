// The header logo is never larger on a smaller screen than on desktop
// (OP#1565): from desktop width up USWDS limited it to 33% of the extended
// header, so it was smaller at 1024px than on tablets. hsg-theme.css allows
// 50% and 5rem there; below desktop width, where the menu collapses, the
// profile's 3rem cap keeps it small enough for the compact navbar.

const logoAt = (width) => {
    cy.viewport(width, 900);
    cy.visit("countries");
    return cy.get(".page-header .usa-logo__img").then(($img) => $img[0].getBoundingClientRect());
};

describe("header logo size", () => {
    it("is no larger below desktop width than at 1024px", () => {
        logoAt(1024).then((desktop) => {
            [390, 800, 1023].forEach((width) => {
                logoAt(width).then((logo) => {
                    expect(logo.width, `width at ${width}px`).to.be.at.most(desktop.width + 1);
                    expect(logo.height, `height at ${width}px`).to.be.at.most(desktop.height + 1);
                });
            });
        });
    });

    it("shrinks where the menu collapses, to fit the compact navbar", () => {
        logoAt(1023).then((logo) => {
            cy.get(".page-header .usa-navbar").then(($bar) => {
                const bar = $bar[0].getBoundingClientRect();
                // 3rem navbar, the logo about 4px clear of its top and bottom edges
                expect(logo.height).to.be.at.most(40 + 0.5);
                expect(logo.top - bar.top, "room above").to.be.at.least(3);
                expect(bar.bottom - logo.bottom, "room below").to.be.at.least(3);
            });
        });
    });

    it("is centred in its row on desktop", () => {
        [1024, 1440].forEach((width) => {
            logoAt(width).then((logo) => {
                cy.get(".page-header .usa-navbar").then(($bar) => {
                    const bar = $bar[0].getBoundingClientRect();
                    expect(logo.top - bar.top, `room above at ${width}px`).to.be.closeTo(bar.bottom - logo.bottom, 1);
                });
            });
        });
    });

    it("stays clear of the header search at 1024px", () => {
        logoAt(1024).then((logo) => {
            cy.get(".page-header .usa-search").first().then(($search) => {
                expect(logo.right).to.be.lessThan($search[0].getBoundingClientRect().left);
            });
        });
    });
});
