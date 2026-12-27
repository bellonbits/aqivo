"""Pattern #12: Builder Pattern — fluent, validated builders for Notifications and Executive Reports."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class NotificationPayload:
    channel: str
    recipient: str
    subject: str
    body: str
    metadata: dict[str, Any] = field(default_factory=dict)


class NotificationBuilder:
    def __init__(self) -> None:
        self._channel = "EMAIL"
        self._recipient = ""
        self._subject = ""
        self._body = ""
        self._metadata: dict[str, Any] = {}

    def channel(self, ch: str) -> "NotificationBuilder":
        self._channel = ch.upper()
        return self

    def to(self, recipient: str) -> "NotificationBuilder":
        self._recipient = recipient.strip()
        return self

    def subject(self, text: str) -> "NotificationBuilder":
        self._subject = text.strip()
        return self

    def body(self, text: str) -> "NotificationBuilder":
        self._body = text.strip()
        return self

    def meta(self, **kwargs: Any) -> "NotificationBuilder":
        self._metadata.update(kwargs)
        return self

    def build(self) -> NotificationPayload:
        if not self._recipient or not self._body:
            raise ValueError("Notification requires both recipient and body")
        return NotificationPayload(
            channel=self._channel,
            recipient=self._recipient,
            subject=self._subject or "Aqivo Notification",
            body=self._body,
            metadata=dict(self._metadata),
        )


@dataclass(frozen=True)
class ReportSpec:
    title: str
    report_type: str
    export_format: str
    sections: list[str]
    filters: dict[str, Any]


class ExecutiveReportBuilder:
    def __init__(self, title: str) -> None:
        self._title = title.strip()
        self._report_type = "EXECUTIVE"
        self._export_format = "PDF"
        self._sections: list[str] = []
        self._filters: dict[str, Any] = {}

    def report_type(self, rtype: str) -> "ExecutiveReportBuilder":
        self._report_type = rtype.upper()
        return self

    def format(self, fmt: str) -> "ExecutiveReportBuilder":
        self._export_format = fmt.upper()
        return self

    def add_section(self, name: str) -> "ExecutiveReportBuilder":
        self._sections.append(name)
        return self

    def filter(self, **kwargs: Any) -> "ExecutiveReportBuilder":
        self._filters.update(kwargs)
        return self

    def build(self) -> ReportSpec:
        if not self._title:
            raise ValueError("Report title cannot be empty")
        return ReportSpec(
            title=self._title,
            report_type=self._report_type,
            export_format=self._export_format,
            sections=list(self._sections) or ["summary"],
            filters=dict(self._filters),
        )
