"""Text-only enrichment using GPT-6 Luna."""

from typing import Literal

from openai import OpenAI
from pydantic import BaseModel, Field


class VideoClassification(BaseModel):
    type: Literal['SONG', 'GAME', 'UNKNOWN']
    confidence: float
    reason: str


class CommentKeyword(BaseModel):
    word: str
    importance: int


class CommentKeywords(BaseModel):
    keywords: list[CommentKeyword] = Field(default_factory=list)


class OpenAITextClient:
    def __init__(self, api_key: str, model: str = 'gpt-6-luna'):
        self.client = OpenAI(api_key=api_key)
        self.model = model

    def parse(self, prompt: str, schema: type[BaseModel]) -> BaseModel:
        response = self.client.responses.parse(
            model=self.model,
            input=[{'role': 'user', 'content': prompt}],
            text_format=schema,
            reasoning={'effort': 'none'},
            store=False,
        )
        if response.output_parsed is None:
            raise ValueError('OpenAI returned no structured output')
        return response.output_parsed

    def classify_video_type(self, title: str, description: str) -> dict:
        prompt = f"""以下のYouTube動画情報から、この動画のタイプを判定してください。

タイトル: {title}
説明: {description}

判定基準:
- SONG: VTuber/歌い手が楽曲をカバー・歌唱している「歌ってみた」動画
- GAME: ゲーム実況やプレイ動画
- UNKNOWN: その他（雑談、配信アーカイブ、企画動画など）

type、confidence（0.0～1.0）、reasonを返してください。"""
        try:
            return self.parse(prompt, VideoClassification).model_dump()
        except Exception as error:
            print(f'Error classifying video type: {type(error).__name__}')
            return {
                'type': 'UNKNOWN', 'confidence': 0.0,
                'reason': 'Classification failed', 'error': type(error).__name__,
            }

    def extract_comment_keywords(self, comments: list[dict]) -> list[dict]:
        if not comments:
            return []
        comment_text = '\n'.join(f"- {comment['text']}" for comment in comments[:100])
        prompt = f"""以下のYouTube動画のコメントから、特徴的なキーワードを抽出してください。

コメント:
{comment_text}

タスク:
1. コメント全体から頻出する特徴的な単語・フレーズを抽出
2. 歌唱評価（上手い、声が良い、表現力など）、感情表現（エモい、感動、切ないなど）、楽曲特徴（高音、アレンジ、テンポなど）、雰囲気（かっこいい、かわいい、儚いなど）を重視
3. 歌手名・曲名などの固有名詞、一般的すぎる言葉（好き、すごい、最高など）、日時を除外
4. 重要度0～100のキーワードを10～20個、重要度順に返す

この動画の歌唱や楽曲の特徴を表す言葉を優先してください。"""
        try:
            result = self.parse(prompt, CommentKeywords)
            return [
                {'word': keyword.word, 'importance': keyword.importance}
                for keyword in result.keywords if keyword.word
            ][:20]
        except Exception as error:
            print(f'Error extracting comment keywords: {type(error).__name__}')
            return []
