"""Mastodon compatibility contract tests.

Verifies that AP responses degrade gracefully to standard ActivityStreams when
consumed by software that does not understand Built custom vocabulary.

See playbook/04-api-design.md §8 and playbook/03-testing.md §Mastodon compat.
"""

import pytest

pytestmark = pytest.mark.contract


# ---------------------------------------------------------------------------
# Actor degradation test
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_actor_degrades_to_ap_person(client):
    """Actor document is a valid ActivityStreams Person with no Built-specific
    required vocabulary. A Mastodon server must be able to parse it.
    """
    response = await client.get(
        "/users/leo",
        headers={"Accept": "application/activity+json"},
    )
    assert response.status_code == 200
    body = response.json()
    # Standard ActivityStreams Person fields required for federation peering.
    assert body["type"] == "Person"
    assert "inbox" in body
    assert "outbox" in body
    assert "followers" in body
    assert "following" in body
    # publicKey is required for HTTP Signature verification (Security vocab).
    assert "publicKey" in body
    # All fields above are standard ActivityStreams / Security vocab — no
    # Built-specific vocabulary is required for the response to parse as a
    # valid AP Person.


# ---------------------------------------------------------------------------
# Model fallback test
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_model_degrades_to_object_note_fallback(client):
    """Model AP response satisfies Mastodon's minimum rendering requirements.

    A Mastodon instance that ignores all Built-specific fields must still be
    able to render the object because:
      - type array includes 'Object' (standard fallback)
      - content field provides an HTML summary
      - attachment array has at least one HTTPS URL (ipfs:// URLs are not loaded
        by Mastodon)
      - tag array is present
      - attributedTo is present and parseable as an actor URI

    Spec ref: playbook/04-api-design.md §8.
    """
    response = await client.get(
        "/users/leo/parametric-bracket",
        headers={"Accept": "application/activity+json"},
    )
    assert response.status_code == 200
    body = response.json()

    # type must be a list and include at least "Object" for Mastodon fallback.
    assert isinstance(body["type"], list)
    assert "Object" in body["type"]

    # content must be a non-empty HTML string for Mastodon post body rendering.
    assert body.get("content"), "Model must have a non-empty 'content' field"
    assert isinstance(body["content"], str)

    # attachment must contain at least one entry with an HTTP(S) URL — not ipfs://.
    # APImage uses 'href' as its URL field (see schemas/base.py APImage).
    # The spec (api-design §8) requires HTTPS in production; http:// is accepted
    # in the test environment because DEBUG=true makes base_url use http://.
    # The critical invariant is that the URL is not an ipfs:// URI (Mastodon
    # cannot load ipfs:// URLs).
    attachments = body.get("attachment", [])
    assert isinstance(attachments, list), "attachment must be a list"
    assert any(
        a.get("href", "").startswith("http")  # http:// or https://
        or a.get("url", "").startswith("http")
        for a in attachments
    ), (
        "Model must have at least one attachment with an HTTP-accessible URL "
        f"(not ipfs://). Attachments: {attachments}"
    )

    # tag must be a list (may be empty in the stub, but must be present).
    assert "tag" in body
    assert isinstance(body["tag"], list)

    # attributedTo must be present for Mastodon to display author context.
    assert body.get("attributedTo"), "Model must have attributedTo set to an actor URI"
