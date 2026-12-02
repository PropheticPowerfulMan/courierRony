/* Initialisation après les modules, avant toute restauration de session. */
// Recovery may already have rendered and filled an incomplete form between deferred scripts.
if (!document.getElementById('app').hasChildNodes()) render();
