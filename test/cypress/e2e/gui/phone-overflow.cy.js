// Nothing runs past the right edge of the screen. body clips horizontal
// overflow (overflow-x: hidden), so anything past the edge would be cut
// off, not scrollable. Elements inside a box that scrolls or clips on its
// own (a wide table, a code sample) are allowed to be wider than it.

const pages = [
    ["/", 390],
    ["/developer/catalog", 390],
    ["/developer/catalog", 1024],
    ["/historicaldocuments/pre-1861/serial-set/all", 390],
    ["/historicaldocuments/status-of-the-series", 390],
    ["/historicaldocuments/citing-frus", 390],
    ["/historicaldocuments/quarterly-releases/2018-q4", 390],
    ["/search/tips", 390],
];

const clipsOwnOverflow = (el, win) => {
    for (let a = el.parentElement; a && a.tagName !== "BODY"; a = a.parentElement) {
        const ox = win.getComputedStyle(a).overflowX;
        if (ox !== "visible") return true;
    }
    return false;
};

describe("no content past the right edge", () => {
    pages.forEach(([path, width]) => {
        it(`keeps ${path} within ${width}px`, () => {
            cy.viewport(width, 844);
            cy.visit(path);
            cy.get("footer.usa-footer").should("exist");
            cy.window().then((win) => {
                const limit = win.document.documentElement.clientWidth + 1;
                const offenders = [...win.document.querySelectorAll("main *, footer *")]
                    .filter((el) => el.getBoundingClientRect().width > 0)
                    .filter((el) => el.getBoundingClientRect().right > limit)
                    .filter((el) => !clipsOwnOverflow(el, win))
                    .map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join(".")} ${Math.round(el.getBoundingClientRect().right)}`);
                expect(offenders, offenders.slice(0, 5).join(", ")).to.be.empty;
            });
        });
    });
});
