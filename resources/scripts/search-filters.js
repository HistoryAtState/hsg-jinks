// The "Filter by" sidebar of the search landing and results pages
// (OP#1432, OP#1436, OP#1440).
//
// Sections: "Entire Office of the Historian Website" is exclusive with the
// sections. Ticking it clears them, ticking a section clears it, and clearing
// the last section ticks it again. It has no name: searching the whole site
// is the absence of a within parameter.
//
// Date: modules/templates/search.xqm renders the filter as separate
// month/day/year and hour/minute/am-pm parts (reference parity with
// hsg-shell), without names, plus hidden start-date/end-date/start-time/
// end-time fields that carry the actual query parameters. This script
//
// - enables the filter, and the volumes filter of the results sidebar, only
//   while "Historical Documents" is the only ticked section, and disables
//   them otherwise so none of it is submitted. Groups marked
//   data-hsg-documents-only="hide" are also hidden then; the sidebar
//   ("disable") keeps them visible (OP#1440);
// - on submit, combines the parts into the hidden fields: a year alone gives
//   "1941", a month and year "1941-12", a full date "1941-12-07"; an hour
//   (with optional minute) gives a 24-hour "HH:MM".
//
// Match options: "Word forms" doesn't combine with "Exact case" or
// "Exact punctuation" (stemming lower-cases and drops punctuation), so it is
// disabled, and so not submitted, while either is ticked. Its own tick stays
// and comes back with it. The server applies the same rule.
//
// Search method (OP#1630): the Keywords radio, the default, would submit
// mode=keyword; it is dropped from the submission, so a keyword search has
// no mode parameter, as before the method had radios. The summary of the
// "Search options" disclosure follows the boxes as they change, worded as
// srch:options-state words it on the server.
//
// Loaded as a classic script at the end of <body> (base10's script.custom),
// so the block keeps its bindings out of the global scope shared by all
// classic scripts.
"use strict";

{
    const FULL_DATE = /^\d{4}-\d{2}-\d{2}$/;

    /** The trimmed value of one date/time part, "" if absent. */
    const part = (scope, name) => scope.querySelector(`[data-part="${name}"]`)?.value.trim() ?? "";

    /** A whole number, or NaN for anything but digits. */
    const digits = (text) => (/^\d+$/.test(text) ? Number(text) : Number.NaN);

    const pad = (number, width) => String(number).padStart(width, "0");

    const inRange = (number, min, max) => number >= min && number <= max;

    const combineDate = (scope) => {
        const year = digits(part(scope, "year"));
        if (Number.isNaN(year)) {
            return "";
        }
        const month = digits(part(scope, "month"));
        if (!inRange(month, 1, 12)) {
            return pad(year, 4);
        }
        const day = digits(part(scope, "day"));
        return inRange(day, 1, 31)
            ? `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
            : `${pad(year, 4)}-${pad(month, 2)}`;
    };

    const combineTime = (scope) => {
        const hour = digits(part(scope, "hour"));
        if (!inRange(hour, 1, 12)) {
            return "";
        }
        const minute = digits(part(scope, "minute"));
        // 12 am is midnight (00), 12 pm is noon (12)
        const hour24 = (hour % 12) + (part(scope, "period") === "pm" ? 12 : 0);
        return `${pad(hour24, 2)}:${pad(inRange(minute, 0, 59) ? minute : 0, 2)}`;
    };

    const combine = () => {
        for (const scope of document.querySelectorAll("[data-date-prefix]")) {
            const { datePrefix: prefix } = scope.dataset;
            const date = document.getElementById(`${prefix}-date`);
            const time = document.getElementById(`${prefix}-time`);
            if (date) {
                date.value = combineDate(scope);
            }
            if (time) {
                // a time only narrows a full date (YYYY-MM-DD); with a year or
                // a month alone it has no meaning
                time.value = FULL_DATE.test(date?.value ?? "") ? combineTime(scope) : "";
            }
            // leave empty fields out of the URL; recomputed on every submit
            for (const field of [date, time]) {
                if (field) {
                    field.disabled = !field.value;
                }
            }
        }
    };

    const sectionBoxes = () => [...document.querySelectorAll('input[type="checkbox"][name="within"]')];

    const entireSiteBox = () => document.querySelector("input[data-hsg-entire-site]");

    /** Keep "Entire Office" and the sections mutually exclusive. */
    const keepExclusive = (changed) => {
        const entire = entireSiteBox();
        if (!entire) {
            return;
        }
        const sections = sectionBoxes();
        const anySection = sections.some((box) => box.checked);
        if (changed !== entire) {
            entire.checked = !anySection;
        } else if (entire.checked) {
            sections.forEach((box) => {
                box.checked = false;
            });
        } else if (!anySection) {
            // nothing would be searched; the whole site is the only default
            entire.checked = true;
        }
    };

    const toggleDocumentsOnly = () => {
        const checked = sectionBoxes().filter((box) => box.checked);
        const active = checked.length === 1 && checked[0].value === "documents";
        for (const group of document.querySelectorAll("[data-hsg-documents-only]")) {
            group.disabled = !active;
            group.hidden = !active && group.dataset.hsgDocumentsOnly === "hide";
        }
    };

    const toggleWordForms = () => {
        const stem = document.querySelector('input[type="checkbox"][name="stem"]');
        if (stem) {
            stem.disabled = [...document.querySelectorAll('input[type="checkbox"][name="case"], input[type="checkbox"][name="punct"]')]
                .some((box) => box.checked);
        }
    };

    const optionsState = () => {
        const state = document.querySelector("[data-hsg-search-state]");
        if (!state) {
            return;
        }
        const ticked = (name) => document.querySelector(`input[type="checkbox"][name="${name}"]`)?.checked;
        const on = [
            ticked("stem") && !ticked("case") && !ticked("punct") ? "Word forms" : null,
            ticked("case") ? "Exact case" : null,
            ticked("punct") ? "Exact punctuation" : null,
        ].filter(Boolean).map((label, i) => (i === 0 ? label : label.toLowerCase()));
        const hybrid = document.querySelector('input[type="radio"][name="mode"][value="hybrid"]')?.checked;
        const strength = currentStrength();
        const strengthLabel = strength === 1 ? "All" : strength === 5 ? "5" : `${strength}+`;
        const keywordStrength = currentKeywordStrength();
        state.textContent = (hybrid ? "Keywords and meaning" : "Keywords")
            + (hybrid && strength !== STRENGTH_DEFAULT ? ` (strength ${strengthLabel})` : "")
            + (keywordStrength !== KEYWORD_STRENGTH_DEFAULT ? ` \u00b7 Keyword strength ${strengthShort(keywordStrength)}` : "")
            + (on.length ? ` \u00b7 ${on.join(", ")} on` : "");
    };

    // Meaning strength (srch:search-options), how strong a meaning match
    // must be to be listed, applies to Keywords and meaning only, so its
    // buttons are enabled with it; the dots and words under them follow the
    // checked one, as srch:strength-sentence words them.
    const STRENGTH_DEFAULT = 4;
    const currentStrength = () =>
        Number(document.querySelector('input[type="radio"][name="meaning-strength"]:checked')?.value || STRENGTH_DEFAULT);
    const toggleStrength = () => {
        const group = document.querySelector(".hsg-search-option--strength");
        if (group) {
            group.disabled = !document.querySelector('input[type="radio"][name="mode"][value="hybrid"]')?.checked;
        }
    };
    const strengthState = () => {
        const s = currentStrength();
        document.querySelectorAll(".hsg-strength__dots i").forEach((dot, i) => {
            dot.className = i < s ? "on" : "off";
        });
        const words = document.querySelector("[data-hsg-strength-state]");
        if (words) {
            words.textContent = s === 1 ? "All matches, however weak"
                : s === 5 ? "5 of 5 only"
                : `${s} of 5 or more${s === STRENGTH_DEFAULT ? " (default)" : ""}`;
        }
    };

    // Keyword strength (srch:search-options), how strong a keyword match
    // must be to be listed, against the search's best keyword match; it
    // applies in either method. Its dots and words follow the checked
    // button, as srch:keyword-strength-sentence words them.
    const KEYWORD_STRENGTH_DEFAULT = 1;
    const strengthShort = (s) => (s === 1 ? "All" : s === 5 ? "5" : `${s}+`);
    const currentKeywordStrength = () =>
        Number(document.querySelector('input[type="radio"][name="keyword-strength"]:checked')?.value || KEYWORD_STRENGTH_DEFAULT);
    const keywordStrengthState = () => {
        const s = currentKeywordStrength();
        document.querySelectorAll(".hsg-keyword-strength__dots i").forEach((dot, i) => {
            dot.className = i < s ? "on" : "off";
        });
        const words = document.querySelector("[data-hsg-keyword-strength-state]");
        if (words) {
            words.textContent = s === 1 ? "All keyword matches (default)"
                : s === 5 ? "5 of 5 only"
                : `${s} of 5 or more`;
        }
    };

    document.addEventListener("change", ({ target }) => {
        if (target.matches('input[type="checkbox"][name="within"], input[data-hsg-entire-site]')) {
            keepExclusive(target);
            toggleDocumentsOnly();
        } else if (target.matches('input[type="checkbox"][name="case"], input[type="checkbox"][name="punct"]')) {
            toggleWordForms();
        }
        if (target.matches('input[name="mode"]')) {
            toggleStrength();
        }
        if (target.matches('input[type="radio"][name="meaning-strength"]')) {
            strengthState();
        }
        if (target.matches('input[type="radio"][name="keyword-strength"]')) {
            keywordStrengthState();
        }
        if (target.matches('input[name="mode"], input[type="radio"][name="meaning-strength"], input[type="radio"][name="keyword-strength"], input[type="checkbox"][name="stem"], input[type="checkbox"][name="case"], input[type="checkbox"][name="punct"]')) {
            optionsState();
        }
    });

    // Keywords is the default: no mode parameter for it; nor a strength
    // for the default one, or for a keyword search; nor a keyword strength
    // for the default one.
    document.addEventListener("formdata", ({ formData }) => {
        if (formData.get("mode") === "keyword") {
            formData.delete("mode");
        }
        if (formData.get("mode") !== "hybrid" || Number(formData.get("meaning-strength")) === STRENGTH_DEFAULT) {
            formData.delete("meaning-strength");
        }
        if (Number(formData.get("keyword-strength")) === KEYWORD_STRENGTH_DEFAULT) {
            formData.delete("keyword-strength");
        }
    });
    toggleStrength();
    toggleWordForms();
    // capture phase: runs before the submit is serialized, for whichever form
    // the filter belongs to (the sidebar joins its form by @form)
    document.addEventListener("submit", combine, true);
}
