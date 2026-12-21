/* Small helpers with no DOM or state. */

export function debounce(fn, wait) {
    let timer = 0;

    return function () {
        const args = arguments;

        clearTimeout(timer);
        timer = setTimeout(function () {
            fn.apply(null, args);
        }, wait);
    };
}

export function initials(name) {
    const letters = name
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map(function (word) {
            const match = word.match(/[\p{L}\p{N}]/u);
            return match ? match[0] : "";
        })
        .join("");

    return (letters || name.trim().slice(0, 1) || "?").toUpperCase();
}

export function sameSet(left, right) {
    return JSON.stringify(left.slice().sort()) === JSON.stringify(right.slice().sort());
}
