# SUP-004: Generate Task-Specific Context Packs

Type: Story
Priority: High
Status: Done

## Context

The memory compiler is the core product behavior. It turns broad memory into a small, useful context pack for an AI agent.

## User Story

As a developer starting a new agent session, I want a compact context pack for my task so that the agent does not need a giant chat history.

## Acceptance Criteria

- `memory compile <task>` generates markdown.
- Output includes project facts, prior decisions, relevant memories, risks, open questions, and sources.
- A token or character budget can be specified.
- Sources are included for each cited memory when available.
- Stale or disputed memories are labeled.
- Context packs can be saved under `.superman/context-packs/`.

## Notes

This should be useful even before embeddings exist. Start with keyword search plus recency and scope ranking.
