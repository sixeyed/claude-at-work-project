@bdd
Feature: Seeing each other in a design

  Everyone with a design open sees everyone else there: a cursor with their name where they
  point, their initials on the layers they have selected, and their initials in the header.
  Someone who leaves is gone from the others' pages at once.

  Background:
    Given Ada is signed in

  # Two browsers and one design, because only a real pointer, a real socket through Canvas and R2,
  # and the real directory prove the whole path. Every rule — the payload, the throttle, the
  # timeout, the header's order and cut-off, the colours — is proven lower down.
  Scenario: Ada sees where Grace points and what she selects, and sees her go
    When Ada creates a new design
    And Ada renames the design to "Team board"
    And Ada draws a rectangle
    Then Ada's canvas is connected
    When Grace opens "Team board" from her Designs page
    Then Grace's canvas is connected
    When Grace points at the canvas
    Then Ada sees Grace's cursor on the canvas
    When Grace selects "Rectangle" in her layers panel
    Then Ada's layers panel shows Grace's initials on "Rectangle"
    And Ada sees Grace in the design's header
    When Grace goes back to her Designs page
    Then Ada no longer sees Grace in the design
