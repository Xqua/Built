from pydantic import BaseModel, ConfigDict, Field


class WebFingerLink(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    rel: str = Field(...)
    type: str | None = Field(default=None)
    href: str | None = Field(default=None)
    template: str | None = Field(default=None)


class WebFingerResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    subject: str = Field(...)
    aliases: list[str] = Field(default_factory=list)
    links: list[WebFingerLink] = Field(default_factory=list)
