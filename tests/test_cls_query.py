import os
import sys
import unittest
from unittest.mock import patch

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from keep.api import cls_client  # noqa: E402
from keep.providers.cube_cls_histogram_provider.cube_cls_histogram_provider import (  # noqa: E402
    _alert_window_ms,
)


class _FakeResp:
    def __init__(self, payload):
        self._payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self._payload


class ClsQueryTest(unittest.TestCase):
    def test_public_endpoint_for_adc_and_qingyuan(self):
        seen = []

        def fake_post(url, headers=None, data=None, timeout=None):
            seen.append(
                {
                    "url": url,
                    "host": headers.get("Host"),
                    "region": headers.get("X-TC-Region"),
                }
            )
            return _FakeResp({"Response": {"Topics": [], "TotalCount": 0}})

        with patch.object(
            cls_client, "load_cls_credentials", return_value=("id", "key", "")
        ), patch.object(cls_client.requests, "post", side_effect=fake_post):
            for region in ("ap-shanghai-adc", "ap-qingyuan"):
                cls_client.cls_api_call(
                    region=region,
                    action="DescribeTopics",
                    payload={"Offset": 0, "Limit": 1},
                )

        self.assertEqual(len(seen), 2)
        for item, region in zip(seen, ("ap-shanghai-adc", "ap-qingyuan")):
            self.assertEqual(item["url"], "https://cls.tencentcloudapi.com")
            self.assertEqual(item["host"], "cls.tencentcloudapi.com")
            self.assertEqual(item["region"], region)
            self.assertNotIn("cls.%s.tencentcloudapi.com" % region, item["url"])

    def test_multi_topic_search_splits_queries(self):
        searched = []

        def fake_resolve(**kwargs):
            name = kwargs["topic_name"]
            return f"id-{name}", name

        def fake_call(**kwargs):
            topic_id = kwargs["payload"]["TopicId"]
            searched.append(topic_id)
            return {
                "Results": [{"RawLog": topic_id, "LogJson": ""}],
                "AnalysisResults": [
                    {
                        "Data": [
                            {"Key": "ts", "Value": "2026-12-30T00:00:00Z"},
                            {"Key": "c", "Value": "2"},
                        ]
                    }
                ],
                "ListOver": True,
                "Analysis": True,
            }

        with patch.object(cls_client, "resolve_topic_id", side_effect=fake_resolve), patch.object(
            cls_client, "cls_api_call", side_effect=fake_call
        ):
            result = cls_client.search_logs(
                region="ap-guangzhou",
                topic_name="cube-stat-log,cube-stat-zy-log",
                query="error | SELECT histogram(cast(__TIMESTAMP__ as timestamp), interval 1 minute) AS ts, count(*) AS c GROUP BY ts ORDER BY ts LIMIT 10000",
                from_ms=1,
                to_ms=2,
            )

        self.assertEqual(searched, ["id-cube-stat-log", "id-cube-stat-zy-log"])
        self.assertEqual(len(result["results"]), 2)
        self.assertEqual(result["analysis_results"][0]["c"], 4)

    def test_window_prefers_raw_logs_then_last_firing(self):
        frm, to = _alert_window_ms(
            {
                "raw_logs_from": 1_700_000_000_000,
                "raw_logs_to": 1_700_000_120_000,
                "lastReceived": "2026-12-30T04:00:00Z",
            }
        )
        self.assertEqual((frm, to), (1_700_000_000_000, 1_700_000_120_000))

        firing_ms = 1_735_531_200_000
        frm, to = _alert_window_ms({"lastReceived": firing_ms})
        self.assertEqual(to - frm, 60 * 60 * 1000)
        self.assertEqual(frm, firing_ms - 30 * 60 * 1000)


if __name__ == "__main__":
    unittest.main()
