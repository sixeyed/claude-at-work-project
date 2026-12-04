@bdd
Feature: Resizable, hideable panels

  On a wide screen Ada sets the sidebar to the width she wants and hides it, and her
  browser remembers both. The limits, the right column, the keyboard, the dot and the
  page keys are proven lower down.

  Background:
    Given Ada is signed in

  Scenario: Ada's wider sidebar stays hidden across a reload and comes back at its width
    When Ada drags the sidebar's edge 64 pixels to the right
    Then Ada's sidebar is 320 pixels wide
    When Ada hides the sidebar
    And Ada reloads CollabHub
    Then Ada's sidebar is hidden
    When Ada shows the sidebar
    Then Ada's sidebar is 320 pixels wide
