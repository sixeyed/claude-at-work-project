@bdd
Feature: Designs

  A design is the canvas half of CollabHub. Anyone in a workspace can make one
  from the Designs page and anyone in it can open and rename it, so the name a
  design is given is the name everyone in the workspace sees.

  Background:
    Given Ada is signed in

  # The one journey a browser is needed for: the name one person gives is the name
  # another reads from the server, and Canvas is migrated, routed and reachable in
  # the stack at all. The name rule, the list's order and every refusal are proven
  # lower down.
  Scenario: Grace opens the design Ada created and renamed
    When Ada creates a new design
    Then Ada is looking at the design "Untitled design"
    When Ada renames the design to "Homepage"
    Then Ada is looking at the design "Homepage"
    When Grace opens "Homepage" from her Designs page
    Then Grace is looking at the design "Homepage"
