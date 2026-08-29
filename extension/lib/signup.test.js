import { describe, it, expect } from "vitest";
import { detectSignup } from "./signup.js";

function docFrom(html) {
  document.body.innerHTML = html;
  return document;
}

describe("detectSignup", () => {
  it("flags a TOS-agreement checkbox", () => {
    expect(detectSignup(docFrom(`<form><input type="checkbox" id="a"><label for="a">I agree to the Terms of Service</label></form>`))).toBe(true);
  });
  it("flags a registration form", () => {
    expect(detectSignup(docFrom(`<form><input type="email"><input type="password"><button>Create account</button></form>`))).toBe(true);
  });
  it("does not flag a plain login form", () => {
    expect(detectSignup(docFrom(`<form><input type="email"><input type="password"><button>Log in</button></form>`))).toBe(false);
  });
  it("does not flag ordinary content", () => {
    expect(detectSignup(docFrom(`<article><p>Hello world</p></article>`))).toBe(false);
  });
});
