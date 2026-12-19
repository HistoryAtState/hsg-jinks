// Footnote pop-ups (pb-popover, drawn by tippy.js): keep each pop-up inside
// the text column, at most as wide as it and as hsg-theme.css's
// --hsg-popover-max-width.
// pb-popover creates its tippy instance with maxWidth "none" (an inline
// style no stylesheet can override) and keeps it within the viewport only,
// so a note on a marker near the start of a line spread across the sidebar.
// The instance is pb-popover's _tippy, set in its firstUpdated; its own
// onShow (which fills in the content) is left alone; pb-popover sets no
// onMount.
document.addEventListener("DOMContentLoaded", function () {
    if (!window.customElements) {
        return;
    }
    customElements.whenDefined("pb-popover").then(function () {
        document.querySelectorAll("pb-popover").forEach(function (popover) {
            popover.updateComplete.then(function () {
                const instance = popover._tippy;
                if (!instance) {
                    return;
                }
                const column = popover.closest("main") || document.body;
                const modifiers = [
                    { name: "preventOverflow", options: { boundary: column, padding: 8 } },
                    { name: "flip", options: { boundary: column } }
                ];
                if (popover.fallbackPlacement) {
                    modifiers[1].options.fallbackPlacements = popover.fallbackPlacement.split(" ");
                }
                instance.setProps({
                    popperOptions: { modifiers: modifiers },
                    // the column's width less the 8px padding each side,
                    // measured when the pop-up opens, so a resize is followed
                    onMount: function (shown) {
                        const width = column.clientWidth - 16;
                        shown.popper.firstElementChild.style.maxWidth =
                            "min(var(--hsg-popover-max-width), " + width + "px)";
                        if (shown.popperInstance) {
                            shown.popperInstance.update();
                        }
                    }
                });
            });
        });
    });
});
