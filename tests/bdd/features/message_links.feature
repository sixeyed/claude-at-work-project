@bdd
Feature: Message links

  Every message has a link. Ada copies it from the message's menu, and opening it
  shows the message where it was said, loaded around it however far back it is,
  and highlighted.

  Background:
    Given Ada is signed in

  # The one journey a browser is needed for: the clipboard, a fresh page load on the
  # link and Messaging's `around` meet only here. Sixty messages after it put the
  # message's window (itself and what is near it) well short of the present, so the
  # list says so with Jump to latest. Window rules, paging and the races are proven in
  # Vitest and against Messaging directly.
  Scenario: Ada opens a link to a message sixty messages back
    Given Ada has created a public channel named "general"
    And Ada has sent "the zeppelin lands at dawn" in "general"
    And Ada has copied the link to "the zeppelin lands at dawn"
    And Grace has sent 60 messages in "general"
    When Ada opens the link she copied
    Then Ada sees "the zeppelin lands at dawn" highlighted
    And Ada is looking at the "general" channel
    And Ada can jump to the latest message
    When Ada jumps to the latest message
    Then Ada sees "filler message 060" in the channel
