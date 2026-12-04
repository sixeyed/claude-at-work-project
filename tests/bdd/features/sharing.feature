@bdd
Feature: Sharing a design

  From an open design, Ada sends it to one of her channels as a message carrying its
  link. A link in a message is a real link, and one to CollabHub opens in place.

  Background:
    Given Ada is signed in

  # The one journey a browser is needed for: the message one window sends, the link
  # the other window renders from it, and the router opening the design with no page
  # load meet only here. The parser, the dialog's rules and the failures are proven in
  # Vitest.
  Scenario: Grace opens the design Ada shared to a channel
    Given Ada has created a public channel named "general"
    And Grace is looking at the "general" channel
    When Ada creates a new design
    And Ada renames the design to "Share check"
    And Ada shares the design to "general"
    Then Ada sees her design was shared to "general"
    And Grace sees "Share check" in the channel without reloading
    When Grace opens the link in "Share check"
    Then Grace is looking at the design "Share check" without reloading
