import globals from "globals";

/** @type {import('eslint').Linter.Config[]} */
export default [
  {
    files: ["**/*.js"],
    ignores: ["**/node_modules/**",
      "**/*.test.*",
      "**/src/services/main/**",
      "**/src/services/membership_program_automation/isolate_integration_test/**",
    ],
    languageOptions: {
      sourceType: "commonjs", // Use CommonJS modules
      globals: {
        ...globals.node,
        ...globals.browser,
        jest: true
      }, // Include Node.js global variables
      ecmaVersion: 2022, // Enable ECMAScript 2022 features
    },
    rules: {
      // ===============================
      // Error Rules
      // ===============================

      // Disallow the use of debugger statements
      // Example:
      // debugger; // ❌ Error
      "no-debugger": "error",

      // Disallow the use of undeclared variables
      // Example:
      // x = 5; // ❌ Error: x is not defined
      "no-undef": "error",

      // Disallow assignments to global variables
      // Example:
      // Object = {}; // ❌ Error
      "no-global-assign": "error",

      // Require all require() calls to be at the top of the file
      // Example:
      // require("fs"); // ✅ Correct at the top of the file
      // function test() {
      //   require("fs"); // ⚠️ Warning
      // }
      "global-require": "warn",

      // Disallow reassignment of variables declared with const
      // Example:
      // const x = 10;
      // x = 20; // ❌ Error
      "no-const-assign": "error",

      // Disallow redeclaring variables
      // Example:
      // let x = 5;
      // let x = 10; // ❌ Error
      "no-redeclare": "error",

      // Disallow unreachable code after return, throw, break, or continue
      // Example:
      // function test() {
      //   return;
      //   console.log("This will never run"); // ❌ Error
      // }
      "no-unreachable": "error",

      // Disallow reassignment of function declarations
      // Example:
      // function test() {}
      // test = 10; // ❌ Error
      "no-func-assign": "error",

      // Disallow empty block statements unless they have a comment
      // Example:
      // try {
      //   // Some code
      // } catch (error) {
      //   //⚠️ Warning if block is empty without a comment
      // }
      "no-empty": ["warn", { "allowEmptyCatch": true }],

      // Disallow reassigning exceptions in catch blocks
      // Example:
      // try {
      //   throw new Error("Test");
      // } catch (err) {
      //   err = "New Value"; // ⚠️ Warning
      // }
      "no-ex-assign": "warn",

      // Disallow invalid regular expressions in RegExp constructors
      // Example:
      // new RegExp("abc["); // ❌ Error: Invalid regular expression
      "no-invalid-regexp": "error",

      // Disallow sparse arrays (arrays with empty slots)
      // Example:
      // const arr = [1, , 3]; // ⚠️ Warning
      "no-sparse-arrays": "warn",

      // Ensure typeof is used with valid string literals
      // Example:
      // typeof x === "strnig"; // ❌ Error: Typo in string
      "valid-typeof": ["error", { "requireStringLiterals": false }],

      // ===============================
      // Warning Rules
      // ===============================

      // Warn when using console.log
      // Example:
      // console.log("Debug info"); // ⚠️ Warning
      "no-console": "warn",

      // Warn about unused variables
      // Example:
      // const x = 10; // ⚠️ Warning: x is never used
      // function test(arg1) { } // ⚠️ Warning: arg1 is never used
      "no-unused-vars": ["warn"],

      // ===============================
      // Style Rules
      // ===============================

      // Require semicolons at the end of statements
      // Example:
      // const x = 10 // ❌ Error
      // const x = 10; // ✅ Correct
      "semi": ["warn", "always"],

      // Require double quotes for strings
      // Example:
      // const x = 'string'; // ❌ Error
      // const x = "string"; // ✅ Correct
      "quotes": ["warn", "double"],
    }
  }
];
