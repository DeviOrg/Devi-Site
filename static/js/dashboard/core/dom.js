/* Building DOM nodes. */

const PROPERTIES = ["value", "checked", "disabled", "selected", "hidden"];

function append(node, child) {
    if (child === null || child === undefined || child === false) {
        return;
    }
    if (Array.isArray(child)) {
        child.forEach(function (item) {
            append(node, item);
        });
        return;
    }
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
}

// h("div", { class: "x", onclick: fn }, child, [children], "text")
export function h(tag, attrs) {
    const node = document.createElement(tag);

    if (attrs) {
        Object.keys(attrs).forEach(function (key) {
            const value = attrs[key];

            if (value === null || value === undefined || value === false) {
                return;
            }
            if (key === "class") {
                node.className = value;
            } else if (key === "style") {
                // CSSOM calls are allowed by the page's CSP, inline style attributes are not.
                Object.keys(value).forEach(function (name) {
                    node.style.setProperty(name, value[name]);
                });
            } else if (key.indexOf("on") === 0 && typeof value === "function") {
                node.addEventListener(key.slice(2), value);
            } else if (PROPERTIES.indexOf(key) >= 0) {
                node[key] = value;
            } else {
                node.setAttribute(key, value === true ? "" : String(value));
            }
        });
    }

    for (let i = 2; i < arguments.length; i++) {
        append(node, arguments[i]);
    }

    return node;
}

export function button(label, classes, onclick, disabled) {
    return h("button", { class: "btn " + classes, type: "button", onclick: onclick, disabled: !!disabled }, label);
}
