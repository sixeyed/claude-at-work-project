@bdd
Feature: Drawing together on a design

  Everyone with a design open draws on it together and sees each other's changes
  without reloading. What the server has acknowledged survives a reload, and what
  someone draws while their network is down reaches everyone once it is back.

  Background:
    Given Ada is signed in

  # The whole journey a browser is needed for: Konva receives a mouse drag, a Yjs update
  # from a browser is stored and folded by the server and comes back after a reload, and
  # the layers panel is how the test sees what was drawn. Every rule — the shape
  # operations, the handshake, the limits, the folds — is proven lower down.
  Scenario: Grace recolours the rectangle Ada draws, and Ada's reload keeps it
    When Ada creates a new design
    And Ada renames the design to "Homepage"
    And Grace opens "Homepage" from her Designs page
    Then Grace's canvas is connected
    When Ada draws a rectangle
    Then Grace's layers panel lists "Rectangle" without reloading
    When Grace fills "Rectangle" with "#e03131"
    Then Ada's layers panel shows "Rectangle" filled with "#e03131" without reloading
    When Ada reloads CollabHub
    And Ada opens "Homepage" from her Designs page
    Then Ada's layers panel shows "Rectangle" filled with "#e03131"

  Scenario: The ellipse Grace draws offline reaches Ada when she is back
    When Ada creates a new design
    And Ada renames the design to "Homepage"
    And Grace opens "Homepage" from her Designs page
    Then Grace's canvas is connected
    When Grace's network drops
    Then Grace's canvas is offline
    When Grace draws an ellipse
    And Grace's network comes back
    Then Grace's canvas is connected
    And Ada's layers panel lists "Ellipse" without reloading
