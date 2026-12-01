@bdd
Feature: Search

  Ada can find something said in any channel she can see by searching for its
  words, and open it where it was said — scrolled to and highlighted, in the
  middle of the conversation around it.

  Background:
    Given Ada is signed in

  # The one journey a browser is needed for: posted, indexed by the Worker, found
  # through Messaging, opened in place. Rows, paging, the jump's cap and its
  # races are proven in Vitest.
  Scenario: Ada finds a message and opens it in its channel
    Given Ada has created a public channel named "general"
    And Ada has sent "the zeppelin lands at dawn" in "general"
    When Ada searches for "zeppelin"
    Then Ada sees "the zeppelin lands at dawn" in the search results
    When Ada opens the search result "the zeppelin lands at dawn"
    Then Ada sees "the zeppelin lands at dawn" highlighted
    And Ada is looking at the "general" channel

  # Filters are resolved in the browser and applied by Messaging. Grace's message in
  # #general is sent last: seeing it means the Worker has indexed the two before it,
  # so their absence is the filters at work, not index lag.
  Scenario: Ada narrows a search to what Grace said in one channel
    Given Ada has created a public channel named "general"
    And Ada has created a public channel named "random"
    And Ada has sent "the zeppelin is late" in "general"
    And Grace has sent "the zeppelin is in the hangar" in "random"
    And Grace has sent "the zeppelin lands at dawn" in "general"
    When Ada searches for "from:@grace in:#general"
    Then Ada sees "the zeppelin lands at dawn" in the search results
    And Ada sees the search filter "from: grace"
    And Ada sees the search filter "in: #general"
    And Ada does not see "the zeppelin is late" in the search results
    And Ada does not see "the zeppelin is in the hangar" in the search results
