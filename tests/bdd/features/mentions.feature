@bdd
Feature: Mentions

  Ada mentions Grace by typing @ and picking her. Wherever Grace is, she sees the mention
  counted on the channel and in her Mentions without reloading, and following it takes her to
  the message and clears both counts.

  Background:
    Given Ada is signed in

  # The one journey a browser is needed for: the picker in Ada's box, Grace's own room and both
  # counts meet only here. Every rule under it is proven in Vitest and against Messaging.
  Scenario: Grace follows Ada's mention to the message
    Given Ada has created a public channel named "general"
    And Ada has created a public channel named "random"
    And Grace is looking at the "random" channel
    When Ada mentions Grace in "general" with "can you look?"
    Then Grace sees 1 mention on "general" without reloading
    And Grace sees 1 new mention in her Mentions without reloading
    When Grace opens her Mentions
    And Grace follows the mention "can you look?"
    Then Grace sees "can you look?" highlighted
    And Grace is looking at the "general" channel
    When Grace reloads CollabHub
    And Grace opens the "random" channel
    Then Grace sees no mentions on "general"
    And Grace sees no new mentions in her Mentions
    When Grace opens her Mentions
    Then Grace's Mentions list "can you look?" as seen
